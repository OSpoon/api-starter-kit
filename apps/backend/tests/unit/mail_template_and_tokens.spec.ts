import { test } from '@japa/runner'

import { generateEmailActionToken, hashEmailActionToken } from '#services/email_auth_token_service'
import { renderMailTemplate } from '#services/mail_service'

test.group('mail template and email action tokens', () => {
  test('renders subject, text, and HTML-escaped safe markup', ({ assert }) => {
    const rendered = renderMailTemplate(
      {
        subject: '【{{appName}}】重置密码\nInjected',
        bodyMarkdown:
          '您好 **{{userName}}**：\n\n[点击重置]({{actionUrl}})\n\n[坏链接](javascript:alert(1))',
      },
      {
        appName: 'Demo',
        userName: '<script>alert(1)</script>',
        actionUrl: 'https://example.com/reset-password?token=abc',
      }
    )

    assert.equal(rendered.subject, '【Demo】重置密码 Injected')
    assert.notInclude(rendered.html, '<script>')
    assert.include(rendered.html, '&lt;script&gt;alert(1)&lt;/script&gt;')
    assert.include(rendered.html, 'href="https://example.com/reset-password?token=abc"')
    assert.notInclude(rendered.html, 'javascript:')
  })

  test('generates high-entropy tokens and deterministic SHA-256 hashes', ({ assert }) => {
    const t1 = generateEmailActionToken()
    const t2 = generateEmailActionToken()

    assert.isAbove(t1.length, 30)
    assert.notEqual(t1, t2)
    assert.match(hashEmailActionToken(t1), /^[a-f0-9]{64}$/)
    assert.equal(hashEmailActionToken(t1), hashEmailActionToken(t1))
  })
})
