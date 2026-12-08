// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    ignores: [
      // Third-party vendor scripts shipped with the theme (Samsung/Magento).
      'themes/**/assets/**',
      // Generated copies of the theme served by the dev server.
      'public/themes/**',
      // Local verification artifacts (downloaded AMP runtime, test output).
      '.verify/**'
    ]
  }
)
