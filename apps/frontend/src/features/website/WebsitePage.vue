<script setup lang="ts">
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

import assistantLogo from '@/assets/assistant-logo.svg'
import PageShell from '@/components/common/PageShell.vue'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { loadLocaleMessages } from '@/i18n'
import { setStoredLocale } from '@/lib/browser-preferences'
import { useSettingsStore } from '@/stores/settings'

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

<style scoped>
.website {
  --website-bg: #0b0b0d;
  --website-text: #f2f2f3;
  --website-secondary: #b9b9c1;
  --website-muted: #a0a0aa;
  --website-faint: #888892;
  --website-panel: #111113;
  --website-soft: #141416;
  --website-raised: #1b1b1f;
  --website-active: #242426;
  --website-line: #ffffff12;
  --website-line-strong: #ffffff20;
  --website-wash: #ffffff03;
  --website-primary: #f0f0f2;
  --website-inverse: #111;
  --website-accent: #eda879;
  --website-accent-muted: #c49e81;
  --website-accent-surface: #31271f;
  --website-accent-line: #624731;
  --website-skeleton: #3c3c43;
  --website-signal: #86b99c;
  --website-shadow: #0006;
  --website-subtle-accent: #d4956015;
  --background: var(--website-bg);
  --foreground: var(--website-text);
  --primary: var(--website-primary);
  --primary-foreground: var(--website-inverse);
  --secondary: var(--website-raised);
  --secondary-foreground: var(--website-text);
  --accent: var(--website-active);
  --accent-foreground: var(--website-text);
  --muted: var(--website-soft);
  --muted-foreground: var(--website-muted);
  --border: var(--website-line-strong);
  --ring: var(--website-accent);
  color-scheme: dark;
  background: var(--website-bg);
  color: var(--website-text);
  overflow: clip;
}
.website--light {
  --website-bg: #fafafa;
  --website-text: #19191c;
  --website-secondary: #484850;
  --website-muted: #62626c;
  --website-faint: #70707b;
  --website-panel: #fff;
  --website-soft: #f3f3f5;
  --website-raised: #ededf0;
  --website-active: #e7e7eb;
  --website-line: #17172212;
  --website-line-strong: #17172224;
  --website-wash: #17172203;
  --website-primary: #202024;
  --website-inverse: #fff;
  --website-accent: #9c522a;
  --website-accent-muted: #8d5a36;
  --website-accent-surface: #f0e7df;
  --website-accent-line: #c7ad97;
  --website-skeleton: #c0c0c9;
  --website-signal: #427f58;
  --website-shadow: #12121b12;
  --website-subtle-accent: #b0794710;
  color-scheme: light;
}

.website__wrap {
  width: 100%;
  max-width: 1480px;
  margin-inline: auto;
  padding-inline: 40px;
}
.website a {
  text-underline-offset: 5px;
}
.website a:focus-visible {
  outline: 2px solid var(--website-accent);
  outline-offset: 5px;
}
.website h1,
.website h2,
.website h3 {
  font-family: var(--font-sans);
}
.website__skip {
  position: absolute;
  top: -100px;
  z-index: 60;
  padding: 12px;
  background: var(--website-primary);
  color: var(--website-inverse);
}
.website__skip:focus {
  top: 8px;
}
.website__header {
  border-bottom: 1px solid var(--website-line);
}
.website__navigation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  min-height: 80px;
}
.website__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.03em;
}
.website__brand img {
  border-radius: 8px;
}
.website__nav-links {
  display: flex;
  gap: 32px;
  font-size: 14px;
  color: var(--website-muted);
}
.website__nav-links a:hover,
.website__footer a:hover {
  color: var(--website-text);
}
.website__hero {
  position: relative;
  display: grid;
  grid-template-columns: 1.05fr 1fr;
  align-items: center;
  gap: 28px;
  padding-block: 72px 56px;
}
.website__hero::before {
  position: absolute;
  inset: 0 -15%;
  background: radial-gradient(ellipse at 80% 65%, #a55b2510, transparent 50%);
  content: '';
  pointer-events: none;
}
.website__hero-copy {
  position: relative;
  z-index: 1;
}
.website__eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 22px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--website-accent);
}
.website__hero .website__eyebrow {
  display: inline-flex;
  padding: 7px 10px;
  border: 1px solid var(--website-accent-line);
  border-radius: 5px;
  background: var(--website-subtle-accent);
}
.website__dot {
  display: inline-block;
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 9px currentColor;
}
.website__hero h1 {
  font-size: clamp(38px, 4.5vw, 76px);
  line-height: 1.18;
  font-weight: 600;
  letter-spacing: -0.055em;
}
.website__hero h1 span {
  color: var(--website-accent);
}
.website__intro {
  max-width: 530px;
  margin-top: 26px;
  color: var(--website-muted);
  font-size: 14px;
  line-height: 1.95;
}
.website__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 30px;
}
.website__actions [data-slot='button'] {
  border-radius: 7px;
  height: 42px;
  padding-inline: 20px;
  font-size: 12px;
}
.website__hero-note {
  margin-top: 18px;
  font-size: 12px;
  color: var(--website-faint);
}
.website__showcase {
  padding-bottom: 72px;
}
.website__showcase-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-block: 16px;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--website-muted);
}
.website__showcase-meta > span:first-child {
  display: flex;
  align-items: center;
  gap: 8px;
}
.website__showcase-meta .website__dot {
  color: var(--website-signal);
}
.website__product-scene {
  position: relative;
  padding: 32px 120px 28px 32px;
  border: 1px solid var(--website-line);
  border-radius: 12px;
  background:
    radial-gradient(ellipse at 80% 20%, #663b242e, transparent 55%),
    linear-gradient(120deg, #1d1d231a, var(--website-soft));
}
.website__product-scene::before {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background-image:
    linear-gradient(var(--website-wash) 1px, transparent 1px),
    linear-gradient(90deg, var(--website-wash) 1px, transparent 1px);
  background-size: 40px 40px;
  content: '';
}
.website__app-window {
  position: relative;
  width: 100%;
  border: 1px solid var(--website-line-strong);
  border-radius: 8px;
  overflow: hidden;
  background: var(--website-panel);
  box-shadow: 0 24px 80px var(--website-shadow);
}
.website__app-window img {
  display: block;
  width: 100%;
  height: auto;
}
.website__phone {
  position: absolute;
  right: 26px;
  bottom: -20px;
  width: 21%;
  max-width: 250px;
  padding: 6px;
  border: 2px solid var(--website-line-strong);
  border-radius: 26px;
  background: var(--website-soft);
  box-shadow: -15px 15px 50px var(--website-shadow);
  transform: rotate(5deg);
}
.website__phone img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 19px;
}
.website__floating-note {
  position: absolute;
  left: 64px;
  bottom: -14px;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 13px 18px;
  border: 1px solid var(--website-line-strong);
  border-radius: 8px;
  background: var(--website-raised);
  box-shadow: 0 8px 24px var(--website-shadow);
  color: var(--website-muted);
}
.website__floating-note > span {
  border-left: 1px solid var(--website-line-strong);
  padding-left: 14px;
  font-size: 9px;
  color: var(--website-text);
}
.website__stack-band {
  border-block: 1px solid var(--website-line);
}
.website__stack {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding-block: 28px;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--website-secondary);
}
.website__stack > :first-child {
  color: var(--website-faint);
  font-family: var(--font-sans);
  font-size: 10px;
}
.website__section {
  padding-block: 100px;
  scroll-margin-top: 24px;
}
.website__section-heading {
  display: flex;
  justify-content: space-between;
  align-items: end;
  gap: 48px;
  margin-bottom: 40px;
}
.website h2 {
  text-wrap: balance;
  font-size: clamp(27px, 3vw, 36px);
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: -0.04em;
}
.website__section-heading .website__eyebrow {
  margin-bottom: 14px;
}
.website__section-heading > p {
  max-width: 350px;
  color: var(--website-muted);
  font-size: 13px;
  line-height: 1.9;
}
.website__platform-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 16px;
}
.website__platform {
  grid-column: span 3;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--website-line);
  border-radius: 10px;
  background: linear-gradient(150deg, var(--website-raised), var(--website-panel) 75%);
  transition:
    border-color 0.2s,
    transform 0.2s;
}
.website__platform:hover {
  border-color: var(--website-accent-line);
  transform: translateY(-3px);
}
.website__platform--admin,
.website__platform--web {
  grid-column: span 6;
}
.website__platform > div:first-child > svg {
  width: 18px;
  height: 18px;
  color: var(--website-secondary);
}
.website__index {
  font-family: var(--font-mono);
  color: var(--website-faint);
  font-size: 9px;
}
.website h3 {
  font-size: 17px;
  font-weight: 500;
  letter-spacing: -0.02em;
}
.website__platform h3 {
  margin-top: 24px;
}
.website__platform--admin h3,
.website__platform--web h3 {
  font-size: 22px;
}
.website__platform > p {
  font-size: 14px;
  color: var(--website-muted);
  line-height: 1.85;
}
.website__platform .website__platform-os {
  margin-block: 6px 12px;
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--website-accent-muted);
}
.website__platform-links {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding-top: 24px;
  margin-top: auto;
  font-size: 13px;
  color: var(--website-text);
}
.website__platform-links a,
.website__api-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.website__platform-links a:hover {
  color: var(--website-accent);
}
.website__platform-visual {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 140px;
  margin-top: 26px;
  overflow: hidden;
  border-bottom: 1px solid var(--website-line);
  color: var(--website-accent-muted);
  background: radial-gradient(
    ellipse at center bottom,
    var(--website-subtle-accent),
    transparent 70%
  );
}
.website__platform--admin .website__platform-visual,
.website__platform--web .website__platform-visual {
  height: 170px;
}
.website__mini-sidebar {
  display: grid;
  align-content: start;
  gap: 14px;
  width: 70px;
  height: 150px;
  padding: 18px 14px;
  border: 1px solid var(--website-line-strong);
  border-right: 0;
  border-radius: 7px 0 0 0;
  background: var(--website-raised);
  transform: translateY(12px);
}
.website__mini-sidebar i {
  width: 100%;
  height: 4px;
  background: var(--website-skeleton);
  border-radius: 2px;
}
.website__mini-sidebar i:first-child {
  background: #a27b5d;
}
.website__mini-table {
  width: 72%;
  height: 150px;
  padding: 18px;
  border: 1px solid var(--website-line-strong);
  border-radius: 0 7px 0 0;
  background: var(--website-soft);
  transform: translateY(12px);
}
.website__mini-table > div {
  display: flex;
  gap: 10px;
  margin-bottom: 20px;
}
.website__mini-table span {
  width: 33%;
  height: 30px;
  border: 1px solid var(--website-accent-line);
  border-radius: 4px;
  background: linear-gradient(135deg, var(--website-subtle-accent), var(--website-soft));
}
.website__mini-table > i {
  display: block;
  height: 6px;
  margin-top: 12px;
  background: linear-gradient(
    90deg,
    #5a4b3e 6%,
    transparent 6% 12%,
    var(--website-skeleton) 12% 65%,
    transparent 65% 80%,
    #3d4d43 80%
  );
  opacity: 0.8;
}
.website__platform--web .website__platform-visual {
  display: block;
  padding: 25px 10%;
}
.website__mini-message {
  display: flex;
  gap: 14px;
}
.website__mini-message img {
  width: 25px;
  height: 25px;
  border-radius: 6px;
}
.website__mini-message > div {
  width: 75%;
  padding-top: 2px;
}
.website__mini-message i {
  display: block;
  width: 100%;
  height: 5px;
  margin-bottom: 12px;
  background: var(--website-skeleton);
  border-radius: 2px;
}
.website__mini-message i:last-child {
  width: 65%;
  background: #6b5745;
}
.website__mini-input {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 18px;
  padding: 12px;
  border: 1px solid var(--website-line-strong);
  border-radius: 6px;
  background: var(--website-raised);
}
.website__mini-input span {
  width: 40%;
  height: 4px;
  background: var(--website-skeleton);
}
.website__mini-window {
  width: 140px;
  height: 95px;
  border: 1px solid var(--website-accent-line);
  border-radius: 7px;
  background: var(--website-raised);
  transform: rotate(-6deg);
  box-shadow:
    10px -10px 0 -1px var(--website-soft),
    10px -10px 0 0 var(--website-accent-line);
}
.website__mini-window > div {
  display: flex;
  gap: 3px;
  padding: 9px;
  border-bottom: 1px solid var(--website-line);
}
.website__mini-window i {
  width: 4px;
  height: 4px;
  background: #6d655e;
  border-radius: 50%;
}
.website__mini-window > svg {
  margin: 20px auto;
}
.website__mini-browser {
  width: 150px;
  height: 105px;
  border: 1px solid var(--website-accent-line);
  border-radius: 7px;
  overflow: hidden;
  background: var(--website-raised);
  transform: perspective(500px) rotateY(-15deg);
}
.website__mini-browser > div:first-child {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 23px;
  padding-inline: 8px;
  background: var(--website-active);
}
.website__mini-browser i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #77695c;
}
.website__mini-browser > div:first-child span {
  height: 5px;
  width: 75%;
  background: var(--website-skeleton);
  border-radius: 2px;
}
.website__mini-browser > div:last-child {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 80px;
  padding-left: 24px;
}
.website__mini-browser > div:last-child span {
  display: grid;
  place-items: center;
  width: 45px;
  height: 100%;
  border-left: 1px solid var(--website-accent-line);
  background: var(--website-accent-surface);
  color: var(--website-accent-muted);
}
.website__mini-phone {
  position: relative;
  z-index: 1;
  width: 62px;
  height: 114px;
  padding: 7px;
  border: 1px solid var(--website-accent-line);
  border-radius: 12px;
  background: var(--website-accent-surface);
  transform: rotate(-10deg);
}
.website__mini-phone > span {
  display: block;
  width: 16px;
  height: 3px;
  margin: 0 auto;
  background: #73604f;
  border-radius: 2px;
}
.website__mini-phone > svg {
  margin: 25px auto;
}
.website__mini-phone i {
  display: block;
  height: 8px;
  border: 1px solid var(--website-accent-line);
  border-radius: 3px;
}
.website__mini-phone--back {
  z-index: 0;
  margin-left: -10px;
  transform: rotate(12deg) translateY(8px);
  border-color: var(--website-accent-line);
  background: var(--website-soft);
}
.website__mini-vault {
  display: grid;
  place-items: center;
  gap: 14px;
  padding: 16px 20px;
  border: 1px solid var(--website-accent-line);
  border-radius: 10px;
  background: linear-gradient(130deg, var(--website-accent-surface), var(--website-panel));
}
.website__mini-vault > div {
  display: flex;
  gap: 4px;
}
.website__mini-vault i {
  width: 6px;
  height: 8px;
  border-radius: 2px;
  background: var(--website-accent-muted);
}
.website__distribution-note {
  margin-top: 20px;
  font-size: 11px;
  color: var(--website-faint);
}
.website__feature-band {
  border-block: 1px solid var(--website-line);
  background: radial-gradient(ellipse at 0 80%, #35281b22, transparent 55%), var(--website-panel);
}
.website__features {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 32px;
}
.website__features article {
  padding-top: 24px;
  border-top: 1px solid var(--website-line);
}
.website__features svg {
  color: var(--website-accent-muted);
  margin-bottom: 24px;
}
.website__features h3 {
  margin-bottom: 14px;
}
.website__features p {
  font-size: 14px;
  color: var(--website-muted);
  line-height: 1.9;
}
.website__backend {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 40px;
  padding: 18px 20px;
  border: 1px solid var(--website-line);
  border-radius: 6px;
  background: var(--website-wash);
  font-size: 11px;
  color: var(--website-muted);
}
.website__backend svg {
  color: var(--website-accent-muted);
}
.website__getting-started {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 64px;
}
.website__start-description {
  max-width: 400px;
  margin-top: 20px;
  font-size: 13px;
  color: var(--website-muted);
  line-height: 1.9;
}
.website__steps {
  display: grid;
  gap: 16px;
  margin-block: 28px;
  font-size: 11px;
  color: var(--website-secondary);
}
.website__steps li {
  display: flex;
  gap: 10px;
  align-items: start;
}
.website__steps svg {
  color: var(--website-accent-muted);
}
.website__terminal {
  min-width: 0;
  border: 1px solid var(--website-line-strong);
  border-radius: 10px;
  background: var(--website-panel);
  box-shadow: 0 12px 60px var(--website-shadow);
  overflow: hidden;
}
.website__terminal-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--website-line);
  background: var(--website-raised);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--website-muted);
}
.website__terminal-content {
  padding: 24px;
  overflow-x: auto;
  font-size: 11px;
  line-height: 1.9;
  color: var(--website-accent-muted);
}
.website__terminal-content p {
  margin-bottom: 8px;
  color: var(--website-faint);
  font-family: var(--font-mono);
  font-size: 10px;
}
.website__terminal-content pre + p {
  margin-top: 22px;
}
.website__resources {
  border-top: 1px solid var(--website-line);
}
.website__resource-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 48px;
}
.website__resource-grid a {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding-block: 24px;
  border-bottom: 1px solid var(--website-line);
}
.website__resource-grid a:hover h3 {
  color: var(--website-accent);
}
.website__resource-grid p {
  margin-top: 6px;
  font-size: 14px;
  color: var(--website-muted);
}
.website__resource-grid svg {
  color: var(--website-faint);
}
.website__api-link {
  margin-top: 24px;
  font-size: 12px;
  color: var(--website-accent-muted);
}
.website__faq {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 64px;
  border-top: 1px solid var(--website-line);
}
.website__faq :deep([data-slot='accordion-content']) {
  color: var(--website-muted);
  line-height: 1.9;
}
.website__faq :deep([data-slot='accordion-trigger']) {
  font-size: 13px;
}
.website__closing {
  position: relative;
  padding-block: 88px;
  border-top: 1px solid var(--website-line);
  background: radial-gradient(ellipse at 50% 110%, #92512c20, transparent 65%);
  text-align: center;
}
.website__closing .website__eyebrow {
  justify-content: center;
  margin-bottom: 16px;
}
.website__closing h2 {
  margin-bottom: 30px;
}
.website__closing-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 24px;
  font-size: 12px;
  color: var(--website-secondary);
}
.website__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding-block: 30px;
  border-top: 1px solid var(--website-line);
}
.website__footer p,
.website__footer a {
  font-size: 10px;
  color: var(--website-muted);
}
.website__footer a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

@media (min-width: 1600px) {
  .website__wrap {
    max-width: min(90vw, 1800px);
    padding-inline: 64px;
  }
  .website__navigation {
    min-height: 88px;
  }
  .website__brand {
    font-size: 18px;
  }
  .website__nav-links {
    font-size: 14px;
    gap: 40px;
  }
  .website__hero {
    gap: 64px;
    padding-block: 88px 72px;
  }
  .website__hero h1 {
    font-size: clamp(76px, 4vw, 96px);
  }
  .website__intro {
    max-width: 600px;
    font-size: 17px;
  }
  .website__hero-note {
    font-size: 12px;
  }
  .website__eyebrow {
    font-size: 12px;
  }
  .website__section {
    padding-block: 120px;
  }
  .website h2 {
    font-size: 44px;
  }
  .website__section-heading > p {
    max-width: 450px;
    font-size: 16px;
  }
  .website__product-scene {
    padding: 42px 180px 36px 42px;
  }

  .website__platform {
    padding: 32px;
  }
  .website__platform-visual {
    height: 170px;
  }
  .website__platform--admin .website__platform-visual,
  .website__platform--web .website__platform-visual {
    height: 210px;
  }
  .website__platform > p,
  .website__features p,
  .website__start-description {
    font-size: 15px;
  }
  .website__platform h3,
  .website__features h3 {
    font-size: 22px;
  }
  .website__platform--admin h3,
  .website__platform--web h3 {
    font-size: 26px;
  }
  .website__platform-links,
  .website__steps,
  .website__terminal-content {
    font-size: 13px;
  }
  .website__platform .website__platform-os,
  .website__index,
  .website__distribution-note {
    font-size: 12px;
  }
  .website__stack {
    font-size: 15px;
  }
  .website__resource-grid h3 {
    font-size: 22px;
  }
  .website__resource-grid p {
    font-size: 14px;
  }
  .website__faq :deep([data-slot='accordion-trigger']) {
    font-size: 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .website__platform {
    transition: none;
  }
  .website__platform:hover {
    transform: none;
  }
}
@media (max-width: 1000px) {
  .website__hero h1 {
    font-size: 48px;
  }
  .website__platform {
    grid-column: span 6;
  }
  .website__product-scene {
    padding: 24px 90px 24px 24px;
  }

  .website__features {
    grid-template-columns: repeat(2, 1fr);
  }
  .website__getting-started {
    gap: 32px;
  }
  .website__nav-links {
    gap: 20px;
  }
}
@media (max-width: 700px) {
  .website__wrap {
    padding-inline: 24px;
  }
  .website__navigation {
    flex-wrap: wrap;
    gap: 16px;
    padding-block: 20px;
  }
  .website__brand {
    font-size: 13px;
  }
  .website__nav-links {
    font-size: 13px;
    order: 3;
    width: 100%;
    justify-content: space-between;
    padding-top: 12px;
    border-top: 1px solid var(--website-line);
  }
  .website__hero {
    grid-template-columns: 1fr;
    gap: 16px;
    padding-block: 48px 24px;
  }
  .website__hero h1 {
    font-size: clamp(37px, 9vw, 54px);
  }
  .website__intro {
    max-width: 100%;
    font-size: 13px;
  }
  .website__showcase {
    padding-bottom: 64px;
  }
  .website__showcase-meta {
    font-size: 8px;
  }
  .website__product-scene {
    padding: 24px;
  }
  .website__app-window {
    display: none;
  }

  .website__floating-note {
    position: static;
    width: fit-content;
    max-width: 100%;
    margin: 20px auto 0;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    padding: 12px;
  }
  .website__floating-note svg {
    width: 13px;
    height: 13px;
  }
  .website__floating-note > span {
    flex-basis: 100%;
    border-left: 0;
    padding-left: 0;
    font-size: 8px;
    text-align: center;
  }
  .website__section {
    padding-block: 64px;
  }
  .website__section-heading {
    flex-direction: column;
    align-items: start;
    gap: 16px;
    margin-bottom: 28px;
  }
  .website h2 {
    font-size: 28px;
  }
  .website__platform-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .website__platform {
    grid-column: auto;
    padding: 22px;
  }
  .website__platform--admin .website__platform-visual,
  .website__platform--web .website__platform-visual {
    height: 140px;
  }
  .website__platform h3,
  .website__platform--admin h3,
  .website__platform--web h3 {
    font-size: 20px;
  }
  .website__platform > p {
    font-size: 13px;
  }
  .website__platform-links {
    font-size: 12px;
  }
  .website__getting-started,
  .website__resource-grid,
  .website__faq {
    grid-template-columns: 1fr;
  }
  .website__features {
    gap: 32px 24px;
  }
  .website__features h3 {
    font-size: 16px;
  }
  .website__backend {
    align-items: start;
  }
  .website__faq {
    gap: 24px;
  }
  .website__closing-link {
    display: flex;
    justify-content: center;
    margin: 22px 0 0;
  }
  .website__footer {
    flex-direction: column;
    align-items: start;
  }
  .website__stack {
    justify-content: start;
    gap: 20px 24px;
  }
  .website__stack > :first-child {
    width: 100%;
  }
}

.website__execution {
  display: grid;
  grid-template-columns: 1fr 1.5fr;
  align-items: center;
  gap: 48px;
  margin-bottom: 48px;
  padding: 32px;
  border: 1px solid var(--website-line-strong);
  border-radius: 12px;
  background: radial-gradient(ellipse at 100% 0, #a2724512, transparent 60%), var(--website-panel);
}
.website__execution-copy .website__eyebrow {
  margin-bottom: 12px;
}
.website__execution-copy h3 {
  font-size: 24px;
  line-height: 1.4;
  text-wrap: balance;
}
.website__execution-copy p {
  margin-top: 12px;
  font-size: 14px;
  line-height: 1.9;
  color: var(--website-muted);
}
.website__flow {
  display: grid;
  gap: 0;
}
.website__flow li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  padding-block: 16px;
  border-bottom: 1px solid var(--website-line);
}
.website__flow li:last-child {
  border-bottom: 0;
}
.website__flow-number {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--website-accent-line);
  border-radius: 7px;
  color: var(--website-accent-muted);
  font-family: var(--font-mono);
  font-size: 12px;
}
.website__flow li > div {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.website__flow strong {
  font-size: 14px;
  font-weight: 500;
}
.website__flow code {
  color: var(--website-muted);
  font-size: 12px;
}
.website__flow svg {
  color: var(--website-faint);
  transform: rotate(90deg);
}
@media (min-width: 1600px) {
  .website__execution {
    padding: 48px;
  }
  .website__execution-copy h3 {
    font-size: 30px;
  }
  .website__flow strong {
    font-size: 17px;
  }
  .website__flow code {
    font-size: 14px;
  }
}
@media (max-width: 1000px) {
  .website__execution {
    grid-template-columns: 1fr;
    gap: 24px;
  }
}
@media (max-width: 700px) {
  .website__phone {
    position: relative;
    width: 100%;
    max-width: 320px;
    right: auto;
    bottom: auto;
    margin: 0 auto;
    transform: none;
    padding: 4px;
    border-radius: 19px;
  }
  .website__phone img {
    border-radius: 13px;
  }
  .website__execution {
    padding: 22px;
  }
  .website__execution-copy h3 {
    font-size: 23px;
  }
  .website__flow li > div {
    flex-direction: column;
    align-items: start;
    gap: 5px;
  }
}

@media (min-width: 1001px) and (prefers-reduced-motion: no-preference) {
  .website__scene {
    translate: 0 var(--hero-scroll, 0px);
  }
  .website__app-window {
    translate: 0 calc(var(--showcase-shift, 0px) * -0.35);
  }
  .website__phone {
    translate: 0 var(--showcase-shift, 0px);
  }
  .website__floating-note {
    translate: 0 calc(var(--showcase-shift, 0px) * -0.5);
  }
  .website__app-window,
  .website__phone,
  .website__floating-note {
    transition: translate 0.2s ease-out;
  }
}

/* shortcut: browsers without scroll timelines keep static sections; add a fallback only when supporting them. */
@supports (animation-timeline: view()) {
  @media (min-width: 1001px) and (prefers-reduced-motion: no-preference) {
    .website {
      isolation: isolate;
    }
    .website::before {
      content: '';
      position: fixed;
      inset: -20vh -5vw;
      z-index: -1;
      pointer-events: none;
      background-image:
        radial-gradient(
          ellipse at 70% 30%,
          color-mix(in srgb, var(--website-accent) 8%, transparent),
          transparent 55%
        ),
        linear-gradient(var(--website-line) 1px, transparent 1px),
        linear-gradient(90deg, var(--website-line) 1px, transparent 1px);
      background-size:
        auto,
        90px 90px,
        90px 90px;
      mask-image: radial-gradient(ellipse, black 15%, transparent 75%);
      animation: website-page-background linear both;
      animation-timeline: scroll(root block);
    }
    .website
      :is(
        .website__section-heading,
        .website__platform-grid,
        .website__execution,
        .website__features,
        .website__getting-started > div:first-child,
        .website__terminal,
        .website__resource-grid,
        .website__faq > div,
        .website__closing > .website__wrap,
        .website__footer
      ) {
      animation: website-page-depth linear both;
      animation-timeline: view(block);
      animation-range: entry 0% exit 100%;
    }
    .website__section-heading,
    .website__getting-started > div:first-child {
      --page-depth: 52px;
    }
    .website__platform-grid,
    .website__features {
      --page-depth: 20px;
    }
    .website__execution,
    .website__resource-grid {
      --page-depth: 32px;
    }
    .website__terminal {
      --page-depth: -36px;
    }
    .website__faq > div:first-child {
      --page-depth: 44px;
    }
    .website__faq > div:last-child {
      --page-depth: -20px;
    }
    .website__closing > .website__wrap {
      --page-depth: 38px;
    }
    .website__footer {
      --page-depth: 14px;
    }
  }
}
@keyframes website-page-depth {
  from {
    transform: translateY(var(--page-depth, 32px));
  }
  to {
    transform: translateY(calc(var(--page-depth, 32px) * -1));
  }
}
@keyframes website-page-background {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-160px);
  }
}

.website__scene {
  position: relative;
  min-width: 0;
  aspect-ratio: 1.13;
  perspective: 1200px;
}
.website__scene-kicker {
  position: absolute;
  top: 0;
  left: 5%;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--website-accent-muted);
}
.website__scene-light {
  position: absolute;
  inset: 5% -5% 12%;
  pointer-events: none;
  background: radial-gradient(
    ellipse at 55% 60%,
    color-mix(in srgb, var(--website-accent) 12%, transparent),
    transparent 65%
  );
}
.website__scene-world {
  position: absolute;
  width: 70%;
  aspect-ratio: 1.6;
  top: 17%;
  left: 8%;
  transform-style: preserve-3d;
  transform: rotateX(48deg) rotateZ(-30deg);
}
.website__scene-plane {
  position: absolute;
  inset: 0;
  border: 1px solid var(--website-accent-line);
  border-radius: 10px;
  background: var(--website-panel);
  box-shadow: 0 12px 20px var(--website-shadow);
  backface-visibility: hidden;
}
.website__scene-plane--foundation {
  --scene-x: -36px;
  --scene-y: 48px;
  --scene-z: -72px;
  transform: translate3d(var(--scene-x), var(--scene-y), var(--scene-z));
  padding: 20px;
  background: linear-gradient(145deg, var(--website-accent-surface), var(--website-panel));
}
.website__scene-plane--runtime {
  --scene-x: 0px;
  --scene-y: 8px;
  --scene-z: 0px;
  transform: translate3d(var(--scene-x), var(--scene-y), var(--scene-z));
  padding: 20px;
  background: linear-gradient(145deg, var(--website-soft), var(--website-panel));
}
.website__scene-plane--client {
  --scene-x: 36px;
  --scene-y: -36px;
  --scene-z: 72px;
  transform: translate3d(var(--scene-x), var(--scene-y), var(--scene-z));
  overflow: hidden;
  border-color: var(--website-line-strong);
  box-shadow:
    0 2px 0 var(--website-accent-line),
    0 16px 30px var(--website-shadow);
}
.website__plane-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--website-text);
  font-size: 13px;
  font-weight: 500;
}
.website__plane-heading > svg {
  color: var(--website-accent-muted);
}
.website__plane-heading > span:last-child {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--website-muted);
}
.website__scene-plane--client .website__plane-heading {
  height: 30px;
  padding-inline: 12px;
  border-bottom: 1px solid var(--website-line);
  background: var(--website-raised);
  font-size: 10px;
}
.website__scene-plane--client img {
  display: block;
  width: 100%;
  height: calc(100% - 30px);
  object-fit: cover;
  object-position: top;
}
.website__foundation-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-block: 24px;
}
.website__foundation-grid span {
  display: grid;
  place-items: center;
  padding: 14px 0;
  border: 1px solid var(--website-accent-line);
  border-radius: 5px;
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--website-accent-muted);
}
.website__plane-rule {
  height: 1px;
  margin-bottom: 14px;
  background: var(--website-accent-line);
}
.website__runtime-route {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-block: 36px;
  color: var(--website-accent-muted);
}
.website__runtime-route > span {
  height: 1px;
  flex: 1;
  background: var(--website-accent-line);
}
.website__scene-mobile {
  position: absolute;
  right: 4%;
  bottom: 19%;
  width: 22%;
  padding: 4px;
  border: 2px solid var(--website-line-strong);
  border-radius: 20px;
  background: var(--website-soft);
  transform: rotateY(-18deg) rotateZ(10deg);
  box-shadow: -12px 18px 30px var(--website-shadow);
}
.website__scene-mobile img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 14px;
}
.website__scene-platforms {
  position: absolute;
  bottom: 6%;
  left: 2%;
  right: 2%;
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 12px 18px;
}
.website__scene-platforms > span {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--website-secondary);
  font-size: 10px;
}
.website__scene-platforms svg {
  color: var(--website-accent-muted);
}
.website__scene-caption {
  position: absolute;
  bottom: -5%;
  width: 100%;
  text-align: center;
  color: var(--website-muted);
  font-size: 10px;
}
@media (prefers-reduced-motion: no-preference) {
  .website__scene-plane {
    animation: website-scene-assemble 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  }
  .website__scene-plane--runtime {
    animation-delay: 0.2s;
  }
  .website__scene-plane--client {
    animation-delay: 0.4s;
  }
  .website__scene-mobile {
    animation: website-scene-mobile 1.1s ease-out 0.65s both;
  }
  .website__scene-platforms {
    animation: website-scene-platforms 0.7s ease-out 0.9s both;
  }
}
@keyframes website-scene-assemble {
  from {
    opacity: 0;
    transform: translate3d(
      calc(var(--scene-x) - 60px),
      calc(var(--scene-y) + 60px),
      calc(var(--scene-z) - 80px)
    );
  }
  to {
    opacity: 1;
    transform: translate3d(var(--scene-x), var(--scene-y), var(--scene-z));
  }
}
@keyframes website-scene-mobile {
  from {
    opacity: 0;
    transform: rotateY(-18deg) rotateZ(10deg) translateY(35px);
  }
  to {
    opacity: 1;
    transform: rotateY(-18deg) rotateZ(10deg) translateY(0);
  }
}
@keyframes website-scene-platforms {
  from {
    opacity: 0;
    translate: 0 12px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
@media (min-width: 1600px) {
  .website__scene {
    max-height: 640px;
  }
  .website__scene-world {
    top: 20%;
  }
  .website__plane-heading {
    font-size: 16px;
  }
  .website__scene-platforms > span,
  .website__scene-caption {
    font-size: 12px;
  }
  .website__scene-kicker {
    font-size: 13px;
  }
  .website__scene-plane--client .website__plane-heading {
    height: 38px;
    font-size: 12px;
  }
  .website__scene-plane--client img {
    height: calc(100% - 38px);
  }
  .website__scene-mobile {
    max-width: 185px;
  }
}
@media (max-width: 1000px) {
  .website__scene-world {
    width: 70%;
    left: 5%;
    top: 21%;
  }
  .website__scene-plane--foundation {
    --scene-x: -20px;
    --scene-y: 30px;
    --scene-z: -45px;
    padding: 12px;
  }
  .website__scene-plane--runtime {
    padding: 12px;
  }
  .website__scene-plane--client {
    --scene-x: 20px;
    --scene-y: -24px;
    --scene-z: 45px;
  }
  .website__plane-heading {
    font-size: 10px;
    gap: 6px;
  }
  .website__foundation-grid {
    gap: 6px;
    margin-block: 14px;
  }
  .website__foundation-grid span {
    padding: 9px 0;
    font-size: 10px;
  }
  .website__runtime-route {
    margin-block: 20px;
    gap: 8px;
  }
  .website__scene-mobile {
    right: 2%;
    border-radius: 13px;
  }
  .website__scene-mobile img {
    border-radius: 8px;
  }
  .website__scene-platforms {
    gap: 10px 12px;
    bottom: 4%;
  }
  .website__scene-platforms > span {
    font-size: 9px;
  }
  .website__scene-kicker {
    font-size: 9px;
  }
  .website__scene-caption {
    font-size: 9px;
    bottom: -10%;
  }
}
@media (max-width: 700px) {
  .website__scene {
    width: 100%;
    max-width: 500px;
    margin: 16px auto 36px;
    aspect-ratio: 0.95;
  }
  .website__scene-world {
    top: 19%;
  }
  .website__scene-mobile {
    bottom: 22%;
  }
  .website__scene-platforms {
    bottom: 5%;
  }
  .website__scene-caption {
    bottom: -8%;
  }
  .website__scene-kicker {
    left: 0;
  }
}

.website__scene-plane--foundation .website__plane-heading,
.website__scene-plane--runtime .website__plane-heading {
  position: absolute;
  left: 20px;
  right: 20px;
  bottom: 22px;
}
@media (max-width: 1000px) {
  .website__scene-plane--foundation .website__plane-heading,
  .website__scene-plane--runtime .website__plane-heading {
    left: 12px;
    right: 12px;
    bottom: 14px;
  }
}
</style>
