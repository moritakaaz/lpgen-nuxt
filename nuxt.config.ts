// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui'
  ],

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  // DIAN: light mode only — never follow the OS/browser dark preference.
  // @nuxtjs/color-mode (bundled with Nuxt UI v4): 'preference' is the
  // default mode ('system' would auto-detect the OS); 'fallback' is used
  // when no preference is detected. Both 'light' forces light always.
  colorMode: {
    preference: 'light',
    fallback: 'light'
  },

  ui: {
    eslint: {
      rules: {
        'no-unknown-classes': 'error',
        'no-conflicting-classes': 'error',
        'no-palette-colors': 'error'
      }
    }
  },

  routeRules: {
    '/': { prerender: true }
  },

  compatibilityDate: '2026-06-30',

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  }
})
