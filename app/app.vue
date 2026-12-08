<script setup lang="ts">
useHead({
  title: 'LP Generator',
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' }
  ],
  link: [
    { rel: 'icon', href: '/favicon.ico' }
  ],
  htmlAttrs: {
    lang: 'id'
  }
})
</script>

<template>
  <UApp :toaster="{ position: 'top-right' }">
    <NuxtPage />
  </UApp>
</template>
