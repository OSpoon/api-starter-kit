import { test } from '@japa/runner'

import {
  assertOutboundUrlAllowed,
  isMetadataOrLinkLocalIp,
  isPrivateOrReservedIp,
  isSameOrigin,
  OutboundUrlError,
  validateOutboundUrl,
} from '#security/outbound_url_guard'
import { validateAiAutomationWebhookUrl } from '#services/ai_automation_schedule'

test.group('Outbound URL SSRF guard', () => {
  test('blocks non-HTTPS, credentials, metadata, loopback, and private targets for webhooks', ({
    assert,
  }) => {
    const blocked = [
      'http://example.com/webhook',
      'ftp://example.com/file',
      'https://user:pass@example.com/webhook',
      'https://example.com/webhook#frag',
      'https://127.0.0.1/webhook',
      'https://localhost/webhook',
      'https://sub.localhost/webhook',
      'https://169.254.169.254/latest/meta-data',
      'https://metadata.google.internal/computeMetadata/v1/',
      'https://100.100.100.200/latest/meta-data',
      'https://10.0.0.1/internal',
      'https://172.16.5.4/internal',
      'https://192.168.1.10/internal',
      'https://100.64.0.1/cgnat',
      'https://0.0.0.0/zero',
      'https://[::1]/loopback',
      'https://[fe80::1]/link-local',
      'https://[fc00::1]/ula',
      'https://[::ffff:127.0.0.1]/mapped-loopback',
      'https://[::ffff:169.254.169.254]/mapped-meta',
    ]

    for (const url of blocked) {
      assert.throws(
        () => validateOutboundUrl(url, { requireHttps: true, rejectHash: true }),
        OutboundUrlError
      )
      assert.throws(() => validateAiAutomationWebhookUrl(url))
    }

    assert.equal(
      validateAiAutomationWebhookUrl('https://93.184.216.34/webhook'),
      'https://93.184.216.34/webhook'
    )
    assert.isTrue(isMetadataOrLinkLocalIp('169.254.169.254'))
    assert.isTrue(isMetadataOrLinkLocalIp('::ffff:169.254.169.254'))
    assert.isTrue(isPrivateOrReservedIp('10.20.30.40'))
    assert.isFalse(isPrivateOrReservedIp('93.184.216.34'))
  })

  test('allows local HTTP AI endpoints while still blocking metadata and bad schemes', ({
    assert,
  }) => {
    assert.equal(
      validateOutboundUrl('http://127.0.0.1:11434/v1', { allowHttp: true, allowPrivate: true })
        .origin,
      'http://127.0.0.1:11434'
    )
    assert.equal(
      validateOutboundUrl('http://localhost:8000/v1', { allowHttp: true, allowPrivate: true })
        .origin,
      'http://localhost:8000'
    )
    for (const url of [
      'file:///etc/passwd',
      'http://user:pass@127.0.0.1:8000/v1',
      'http://169.254.169.254/latest/meta-data',
      'http://metadata.google.internal/',
      'http://100.100.100.200/',
      'http://[fe80::1]/',
      'http://[fd00:ec2::254]/latest/meta-data',
      'http://[fd00:0ec2::254]/latest/meta-data',
      'http://[fd00:0ec2:0:0:0:0:0:254]/latest/meta-data',
    ]) {
      assert.throws(
        () => validateOutboundUrl(url, { allowHttp: true, allowPrivate: true }),
        OutboundUrlError
      )
    }
    assert.isTrue(isMetadataOrLinkLocalIp('fd00:ec2::254'))
    assert.isTrue(isMetadataOrLinkLocalIp('fd00:0ec2::254'))
    assert.isTrue(isMetadataOrLinkLocalIp('fd00:0ec2:0:0:0:0:0:254'))
  })

  test('blocks expanded IPv4-mapped, IPv4-compatible, and NAT64 embedded IPv4 bypasses', async ({
    assert,
  }) => {
    const metadataEmbedded = [
      '0:0:0:0:0:ffff:169.254.169.254',
      '0:0:0:0:0:ffff:a9fe:a9fe',
      '::169.254.169.254',
      '0:0:0:0:0:0:a9fe:a9fe',
      '64:ff9b::169.254.169.254',
      '0064:ff9b:0:0:0:0:a9fe:a9fe',
      '64:ff9b::100.100.100.200',
    ]
    for (const ip of metadataEmbedded) {
      assert.isTrue(isMetadataOrLinkLocalIp(ip), `expected metadata/link-local: ${ip}`)
      assert.throws(
        () =>
          validateOutboundUrl(`http://[${ip}]/latest/meta-data`, {
            allowHttp: true,
            allowPrivate: true,
          }),
        OutboundUrlError,
        /不允许访问/
      )
      await assert.rejects(
        () =>
          assertOutboundUrlAllowed('https://embedded-meta.example/', {
            allowHttp: true,
            allowPrivate: true,
            lookup: async () => [{ address: ip, family: 6 }],
          }),
        OutboundUrlError
      )
    }

    const privateEmbedded = [
      '0:0:0:0:0:ffff:127.0.0.1',
      '0:0:0:0:0:ffff:7f00:1',
      '::127.0.0.1',
      '::7f00:1',
      '64:ff9b::127.0.0.1',
      '64:ff9b::10.0.0.1',
    ]
    for (const ip of privateEmbedded) {
      assert.isTrue(isPrivateOrReservedIp(ip), `expected private/reserved: ${ip}`)
      assert.throws(
        () => validateOutboundUrl(`https://[${ip}]/internal`, { requireHttps: true }),
        OutboundUrlError,
        /不允许访问/
      )
    }

    assert.isFalse(isPrivateOrReservedIp('64:ff9b::93.184.216.34'))
    assert.isFalse(isMetadataOrLinkLocalIp('64:ff9b::93.184.216.34'))
    assert.equal(
      validateOutboundUrl('https://[64:ff9b::93.184.216.34]/webhook', { requireHttps: true })
        .protocol,
      'https:'
    )
  })

  test('checks DNS-resolved addresses against SSRF policy', async ({ assert }) => {
    await assert.rejects(
      () =>
        assertOutboundUrlAllowed('https://rebind.example/webhook', {
          requireHttps: true,
          lookup: async () => [{ address: '127.0.0.1', family: 4 }],
        }),
      OutboundUrlError
    )
    await assert.rejects(
      () =>
        assertOutboundUrlAllowed('https://meta.example/v1', {
          allowHttp: true,
          allowPrivate: true,
          lookup: async () => [{ address: '169.254.169.254', family: 4 }],
        }),
      OutboundUrlError
    )
    const allowed = await assertOutboundUrlAllowed('https://public.example/webhook', {
      requireHttps: true,
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    })
    assert.equal(allowed.addresses[0]?.address, '93.184.216.34')
  })

  test('compares origins strictly for cross-service key fallback', ({ assert }) => {
    assert.isTrue(isSameOrigin('https://api.example.com/v1', 'https://api.example.com/v2'))
    assert.isFalse(isSameOrigin('https://api.example.com/v1', 'https://other.example.com/v1'))
    assert.isFalse(isSameOrigin('https://api.example.com/v1', 'http://api.example.com/v1'))
    assert.isFalse(isSameOrigin(null, 'https://api.example.com/v1'))
  })
})
