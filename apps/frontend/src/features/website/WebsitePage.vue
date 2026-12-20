<script setup lang="ts">
import assistantLogo from '@api-starter-kit/ai-chat/assets/assistant-logo.svg'
import { useSettingsStore } from '@api-starter-kit/api-client/stores/settings'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@api-starter-kit/ui/accordion'
import { Button } from '@api-starter-kit/ui/button'
import PageShell from '@api-starter-kit/ui/common/PageShell.vue'
import { setStoredLocale } from '@api-starter-kit/ui/lib/browser-preferences'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  Code2,
  Command,
  Fingerprint,
  Globe,
  Languages,
  Layers,
  MessageSquare,
  Monitor,
  Moon,
  PanelRight,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
} from '@lucide/vue'
import { useTitle } from '@vueuse/core'

import { loadLocaleMessages } from '@/i18n'

const { t, locale } = useI18n()
const settings = useSettingsStore()
const colorMode = useColorMode({ attribute: 'class' })
const isDark = computed(() => colorMode.value === 'dark')
const reducedMotion = usePreferredReducedMotion()
const heroRef = ref<HTMLElement | null>(null)
const sceneRef = ref<HTMLElement | null>(null)
const wideScreen = useMediaQuery('(min-width: 1001px)')
const motionActive = computed(() => wideScreen.value && reducedMotion.value !== 'reduce')
const { top: sceneTop, height: sceneHeight } = useElementBounding(sceneRef)
const { top: heroTop, height: heroHeight } = useElementBounding(heroRef)
const { height: viewportHeight } = useWindowSize()
const heroStyle = computed(() => ({
  '--hero-scroll': `${motionActive.value ? Math.max(0, Math.min(1, -heroTop.value / Math.max(heroHeight.value, 1))) * 24 : 0}px`,
}))
const sceneStyle = computed(() => ({
  '--showcase-shift': `${motionActive.value ? Math.max(-1, Math.min(1, (viewportHeight.value / 2 - (sceneTop.value + sceneHeight.value / 2)) / Math.max(viewportHeight.value * 0.6, 1))) * 64 : 0}px`,
}))

useTitle(
  computed(() => `${settings.platformName} · ${t('website.title')}`),
  {
    restoreOnUnmount: (originalTitle) => originalTitle,
  }
)

const repositoryUrl = import.meta.env.VITE_REPOSITORY_URL?.trim().replace(/\/+$/, '') || ''
const apiDocsUrl = import.meta.env.VITE_API_DOCS_URL?.trim() || ''
const repoLink = (path: string) => `${repositoryUrl}/${path}`
const platforms = [
  {
    id: 'admin',
    icon: Layers,
    stack: 'Vue 3',
    path: 'apps/frontend',
    doc: 'docs/getting-started.md',
  },
  {
    id: 'web',
    icon: Globe,
    stack: 'Vue 3',
    path: 'apps/assistant-web',
    doc: 'apps/assistant-web/README.md',
  },
  {
    id: 'desktop',
    icon: Monitor,
    stack: 'Tauri',
    path: 'apps/assistant-desktop',
    doc: 'apps/assistant-desktop/README.md',
  },
  {
    id: 'extension',
    icon: PanelRight,
    stack: 'Chrome MV3',
    path: 'apps/assistant-extension',
    doc: 'apps/assistant-extension/README.md',
  },
  {
    id: 'mobile',
    icon: Smartphone,
    stack: 'Capacitor',
    path: 'apps/assistant-mobile',
    doc: 'apps/assistant-mobile/README.md',
  },
  {
    id: 'authenticator',
    icon: Fingerprint,
    stack: 'Capacitor',
    path: 'apps/authenticator-mobile',
    doc: 'apps/authenticator-mobile/README.md',
  },
]
const features = [
  { id: 'security', icon: ShieldCheck },
  { id: 'assistant', icon: Bot },
  { id: 'knowledge', icon: BookOpen },
  { id: 'api', icon: Code2 },
]
const resources = [
  { id: 'start', path: 'docs/getting-started.md' },
  { id: 'development', path: 'docs/development.md' },
  { id: 'deployment', path: 'docs/deployment.md' },
  { id: 'architecture', path: 'docs/ai-assistant-architecture.md' },
]
const screenshots = import.meta.glob<string>('./assets/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
const screenshotVariant = computed(
  () => `${locale.value.startsWith('zh') ? 'zh-CN' : 'en'}-${isDark.value ? 'dark' : 'light'}`
)
const screenshot = (device: 'desktop' | 'mobile') =>
  screenshots[`./assets/assistant-${device}-${screenshotVariant.value}.png`]

const technologies = [
  'AdonisJS 7',
  'Vue 3',
  'PostgreSQL',
  'TypeScript',
  'Tauri',
  'Capacitor',
  'pnpm / Turborepo',
]

async function toggleLocale() {
  const next = locale.value.startsWith('zh') ? 'en' : 'zh-CN'
  await loadLocaleMessages(next)
  locale.value = next
  setStoredLocale(next)
}
</script>

<template>
  <PageShell
    :lang="locale"
    title=""
    header-class="hidden"
    class="website h-auto min-h-screen gap-0 p-0"
    :class="{ 'website--light': !isDark }"
    :data-theme="isDark ? 'dark' : 'light'"
  >
    <a class="website__skip" href="#main">{{ t('website.skip') }}</a>
    <header class="website__header">
      <div class="website__wrap website__navigation">
        <RouterLink class="website__brand" :to="{ name: 'home' }">
          <img :src="assistantLogo" alt="" class="size-8" />
          <span>{{ settings.platformName }}</span>
        </RouterLink>
        <nav class="website__nav-links" :aria-label="t('website.navigation')">
          <a href="#platforms">{{ t('website.nav.platforms') }}</a>
          <a href="#features">{{ t('website.nav.features') }}</a>
          <a href="#resources">{{ t('website.nav.docs') }}</a>
        </nav>
        <div class="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            :title="t(isDark ? 'website.theme_light' : 'website.theme_dark')"
            :aria-label="t(isDark ? 'website.theme_light' : 'website.theme_dark')"
            @click="colorMode = isDark ? 'light' : 'dark'"
          >
            <Sun v-if="isDark" class="size-4" aria-hidden="true" /><Moon
              v-else
              class="size-4"
              aria-hidden="true"
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            :title="t('website.language')"
            :aria-label="t('website.language')"
            @click="toggleLocale"
          >
            <Languages class="size-4" aria-hidden="true" />
          </Button>
          <Button as-child size="sm" variant="outline">
            <RouterLink :to="{ name: 'dashboard' }"
              >{{ t('website.console') }}<ArrowUpRight class="size-3.5" aria-hidden="true"
            /></RouterLink>
          </Button>
        </div>
      </div>
    </header>

    <main id="main" tabindex="-1">
      <section
        ref="heroRef"
        class="website__wrap website__hero"
        :style="heroStyle"
        aria-labelledby="hero-title"
      >
        <div class="website__hero-copy">
          <p class="website__eyebrow">
            <span class="website__dot" />{{ t('website.eyebrow')
            }}<ArrowUpRight class="size-3" aria-hidden="true" />
          </p>
          <h1 id="hero-title">
            {{ t('website.headline') }}<br /><span>{{ t('website.headline_accent') }}</span>
          </h1>
          <p class="website__intro">{{ t('website.intro') }}</p>
          <div class="website__actions">
            <Button as-child size="lg"
              ><a href="#start"
                >{{ t('website.start') }}<ArrowRight class="size-4" aria-hidden="true" /></a
            ></Button>
            <Button v-if="repositoryUrl" as-child size="lg" variant="outline"
              ><a :href="repositoryUrl" target="_blank" rel="noopener noreferrer"
                >{{ t('website.source') }}<Code2 class="size-4" aria-hidden="true" /></a
            ></Button>
          </div>
          <p class="website__hero-note">{{ t('website.hero_note') }}</p>
        </div>
        <div class="website__scene" role="img" :aria-label="t('website.hero_scene.alt')">
          <p class="website__scene-kicker">{{ t('website.hero_scene.kicker') }}</p>
          <div class="website__scene-light" aria-hidden="true" />
          <div class="website__scene-world" aria-hidden="true">
            <div class="website__scene-plane website__scene-plane--foundation">
              <div class="website__plane-heading">
                <ShieldCheck class="size-5" /><span>{{ t('website.hero_scene.foundation') }}</span
                ><span>01</span>
              </div>
              <div class="website__foundation-grid">
                <span>API</span><span>RBAC</span><span>Auth</span><span>Audit</span>
              </div>
              <div class="website__plane-rule" />
            </div>
            <div class="website__scene-plane website__scene-plane--runtime">
              <div class="website__plane-heading">
                <Sparkles class="size-5" /><span>AI Runtime</span><span>02</span>
              </div>
              <div class="website__runtime-route">
                <BookOpen class="size-6" /><span /><Bot class="size-6" /><span /><ShieldCheck
                  class="size-6"
                />
              </div>
            </div>
            <div class="website__scene-plane website__scene-plane--client">
              <div class="website__plane-heading">
                <Globe class="size-4" /><span>{{ t('website.hero_scene.client') }}</span
                ><span>03</span>
              </div>
              <img :src="screenshot('desktop')" alt="" width="1180" height="680" decoding="async" />
            </div>
          </div>
          <div class="website__scene-mobile" aria-hidden="true">
            <img :src="screenshot('mobile')" alt="" width="390" height="780" decoding="async" />
          </div>
          <div class="website__scene-platforms" aria-hidden="true">
            <span v-for="platform in platforms" :key="platform.id"
              ><component :is="platform.icon" class="size-4" /><span>{{
                t(`website.platforms.${platform.id}.short`)
              }}</span></span
            >
          </div>
          <p class="website__scene-caption">{{ t('website.hero_scene.caption') }}</p>
        </div>
      </section>

      <section class="website__wrap website__showcase" :aria-label="t('website.visual.preview')">
        <div class="website__showcase-meta">
          <span><span class="website__dot" />{{ t('website.visual.workspace') }}</span
          ><span>{{ t('website.visual.preview') }}</span>
        </div>
        <div ref="sceneRef" class="website__product-scene" :style="sceneStyle">
          <div class="website__app-window">
            <img
              :src="screenshot('desktop')"
              :alt="t('website.visual.desktop_alt')"
              width="1180"
              height="680"
              decoding="async"
            />
          </div>
          <div class="website__phone">
            <img
              :src="screenshot('mobile')"
              :alt="t('website.visual.mobile_alt')"
              width="390"
              height="780"
              decoding="async"
            />
          </div>
          <div class="website__floating-note" aria-hidden="true">
            <Monitor class="size-4" /><Globe class="size-4" /><PanelRight
              class="size-4"
            /><Smartphone class="size-4" /><span>{{ t('website.visual.shared') }}</span>
          </div>
        </div>
      </section>

      <div class="website__stack-band">
        <div class="website__wrap website__stack">
          <span>{{ t('website.stack') }}</span
          ><span v-for="tech in technologies" :key="tech">{{ tech }}</span>
        </div>
      </div>

      <section
        id="platforms"
        class="website__wrap website__section"
        aria-labelledby="platforms-title"
      >
        <div class="website__section-heading">
          <div>
            <p class="website__eyebrow">{{ t('website.platforms_eyebrow') }}</p>
            <h2 id="platforms-title">{{ t('website.platforms_title') }}</h2>
          </div>
          <p>{{ t('website.platforms_description') }}</p>
        </div>
        <div class="website__platform-grid">
          <article
            v-for="(platform, index) in platforms"
            :key="platform.id"
            :class="['website__platform', `website__platform--${platform.id}`]"
          >
            <div class="flex items-center justify-between">
              <component :is="platform.icon" class="size-6" aria-hidden="true" /><span
                class="website__index"
                >0{{ index + 1 }} / {{ platform.stack }}</span
              >
            </div>
            <div class="website__platform-visual" aria-hidden="true">
              <template v-if="platform.id === 'admin'"
                ><div class="website__mini-sidebar"><i /><i /><i /><i /></div>
                <div class="website__mini-table">
                  <div><span /><span /><span /></div>
                  <i /><i /><i /><i /></div
              ></template>
              <template v-else-if="platform.id === 'web'"
                ><div class="website__mini-message">
                  <img :src="assistantLogo" alt="" />
                  <div><i /><i /><i /></div>
                </div>
                <div class="website__mini-input"><span /><ArrowUpRight class="size-3" /></div
              ></template>
              <template v-else-if="platform.id === 'desktop'"
                ><div class="website__mini-window">
                  <div><i /><i /><i /></div>
                  <Command class="size-8" /></div
              ></template>
              <template v-else-if="platform.id === 'extension'"
                ><div class="website__mini-browser">
                  <div><i /><span /></div>
                  <div>
                    <Code2 class="size-7" /><span><Sparkles class="size-5" /></span>
                  </div></div
              ></template>
              <template v-else-if="platform.id === 'mobile'"
                ><div class="website__mini-phone"><span /><Sparkles class="size-6" /><i /></div>
                <div class="website__mini-phone website__mini-phone--back">
                  <span /><MessageSquare class="size-6" /><i /></div
              ></template>
              <template v-else
                ><div class="website__mini-vault">
                  <Fingerprint class="size-10" />
                  <div><i /><i /><i /><i /><i /><i /></div></div
              ></template>
            </div>
            <h3>{{ t(`website.platforms.${platform.id}.title`) }}</h3>
            <p class="website__platform-os">{{ t(`website.platforms.${platform.id}.os`) }}</p>
            <p>{{ t(`website.platforms.${platform.id}.description`) }}</p>
            <div class="website__platform-links">
              <a v-if="platform.id === 'admin'" href="/dashboard"
                >{{ t('website.console') }}<ArrowUpRight class="size-3.5" aria-hidden="true"
              /></a>
              <a
                v-if="repositoryUrl"
                :href="repoLink(`blob/main/${platform.doc}`)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`${t(`website.platforms.${platform.id}.title`)} · ${t('website.platform_guide')}`"
                >{{ t('website.platform_guide') }}<ArrowUpRight class="size-3.5" aria-hidden="true"
              /></a>
              <a
                v-if="repositoryUrl"
                :href="repoLink(`tree/main/${platform.path}`)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`${t(`website.platforms.${platform.id}.title`)} · ${t('website.code')}`"
                >{{ t('website.code') }}<Code2 class="size-3.5" aria-hidden="true"
              /></a>
            </div>
          </article>
        </div>
        <p class="website__distribution-note">{{ t('website.distribution_note') }}</p>
      </section>

      <section id="features" class="website__feature-band" aria-labelledby="features-title">
        <div class="website__wrap website__section">
          <div class="website__section-heading">
            <div>
              <p class="website__eyebrow">{{ t('website.features_eyebrow') }}</p>
              <h2 id="features-title">{{ t('website.features_title') }}</h2>
            </div>
            <p>{{ t('website.features_description') }}</p>
          </div>
          <div class="website__execution">
            <div class="website__execution-copy">
              <span class="website__eyebrow">{{ t('website.flow.eyebrow') }}</span>
              <h3>{{ t('website.flow.title') }}</h3>
              <p>{{ t('website.flow.description') }}</p>
            </div>
            <ol class="website__flow">
              <li
                v-for="(step, index) in ['question', 'retrieve', 'authorize', 'respond']"
                :key="step"
              >
                <span class="website__flow-number">0{{ index + 1 }}</span>
                <div>
                  <strong>{{ t(`website.flow.${step}.title`) }}</strong
                  ><code>{{ t(`website.flow.${step}.code`) }}</code>
                </div>
                <ArrowRight v-if="index < 3" class="size-4" aria-hidden="true" />
              </li>
            </ol>
          </div>
          <div class="website__features">
            <article v-for="feature in features" :key="feature.id">
              <component :is="feature.icon" class="size-6" aria-hidden="true" />
              <h3>{{ t(`website.features.${feature.id}.title`) }}</h3>
              <p>{{ t(`website.features.${feature.id}.description`) }}</p>
            </article>
          </div>
          <div class="website__backend">
            <Server class="size-5 shrink-0" aria-hidden="true" />
            <p>{{ t('website.backend') }}</p>
          </div>
        </div>
      </section>

      <section
        id="start"
        class="website__wrap website__section website__getting-started"
        aria-labelledby="start-title"
      >
        <div>
          <p class="website__eyebrow">{{ t('website.start_eyebrow') }}</p>
          <h2 id="start-title">{{ t('website.start_title') }}</h2>
          <p class="website__start-description">{{ t('website.start_description') }}</p>
          <ol class="website__steps">
            <li v-for="step in ['environment', 'configure', 'launch']" :key="step">
              <Check class="size-4 shrink-0" aria-hidden="true" /><span>{{
                t(`website.steps.${step}`)
              }}</span>
            </li>
          </ol>
          <Button v-if="repositoryUrl" as-child variant="outline"
            ><a
              :href="repoLink('blob/main/docs/getting-started.md')"
              target="_blank"
              rel="noopener noreferrer"
              >{{ t('website.full_guide') }}<ArrowUpRight class="size-4" aria-hidden="true" /></a
          ></Button>
        </div>
        <div class="website__terminal">
          <div class="website__terminal-bar">
            <Terminal class="size-4" aria-hidden="true" /><span>{{
              t('website.terminal_title')
            }}</span
            ><span class="ml-auto">pnpm</span>
          </div>
          <div class="website__terminal-content">
            <p># {{ t('website.terminal_install') }}</p>
            <pre><code>pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env</code></pre>
            <p># {{ t('website.terminal_configure') }}</p>
            <pre><code>openssl rand -hex 32</code></pre>
            <p># {{ t('website.terminal_launch') }}</p>
            <pre><code>pnpm docker
pnpm --dir apps/backend exec node ace migration:run
pnpm dev</code></pre>
          </div>
        </div>
      </section>

      <section
        id="resources"
        class="website__wrap website__section website__resources"
        aria-labelledby="resources-title"
      >
        <div class="website__section-heading">
          <div>
            <p class="website__eyebrow">{{ t('website.resources_eyebrow') }}</p>
            <h2 id="resources-title">{{ t('website.resources_title') }}</h2>
          </div>
          <p>{{ t('website.resources_description') }}</p>
        </div>
        <div v-if="repositoryUrl" class="website__resource-grid">
          <a
            v-for="resource in resources"
            :key="resource.id"
            :href="repoLink(`blob/main/${resource.path}`)"
            target="_blank"
            rel="noopener noreferrer"
            ><div>
              <h3>{{ t(`website.resources.${resource.id}.title`) }}</h3>
              <p>{{ t(`website.resources.${resource.id}.description`) }}</p>
            </div>
            <ArrowUpRight class="size-5 shrink-0" aria-hidden="true"
          /></a>
        </div>
        <p v-else class="text-muted-foreground">{{ t('website.docs_unavailable') }}</p>
        <a
          v-if="apiDocsUrl"
          class="website__api-link"
          :href="apiDocsUrl"
          target="_blank"
          rel="noopener noreferrer"
          >{{ t('website.api_docs') }}<ArrowUpRight class="size-4" aria-hidden="true"
        /></a>
      </section>

      <section class="website__wrap website__section website__faq" aria-labelledby="faq-title">
        <div>
          <p class="website__eyebrow">{{ t('website.faq_eyebrow') }}</p>
          <h2 id="faq-title">{{ t('website.faq_title') }}</h2>
        </div>
        <Accordion type="single" collapsible
          ><AccordionItem
            v-for="id in ['license', 'backend', 'distribution', 'business']"
            :key="id"
            :value="id"
            ><AccordionTrigger>{{ t(`website.faq.${id}.question`) }}</AccordionTrigger
            ><AccordionContent>{{ t(`website.faq.${id}.answer`) }}</AccordionContent></AccordionItem
          ></Accordion
        >
      </section>

      <section class="website__closing">
        <div class="website__wrap">
          <p class="website__eyebrow">{{ t('website.closing_eyebrow') }}</p>
          <h2>{{ t('website.closing_title') }}</h2>
          <Button as-child size="lg"
            ><a href="#start"
              >{{ t('website.start') }}<ArrowRight class="size-4" aria-hidden="true" /></a></Button
          ><a href="#platforms" class="website__closing-link"
            >{{ t('website.explore') }}<ArrowDown class="size-4" aria-hidden="true"
          /></a>
        </div>
      </section>
    </main>

    <footer class="website__wrap website__footer">
      <div class="website__brand">
        <img :src="assistantLogo" alt="" class="size-6" /><span>{{ settings.platformName }}</span>
      </div>
      <p>{{ t('website.footer') }}</p>
      <a
        v-if="repositoryUrl"
        :href="repoLink('blob/main/LICENSE')"
        target="_blank"
        rel="noopener noreferrer"
        >{{ t('website.license') }}<ArrowUpRight class="size-3.5" aria-hidden="true"
      /></a>
    </footer>
  </PageShell>
</template>

<style scoped src="./WebsitePage.css"></style>
