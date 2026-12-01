import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Zenth — AI Fitness OS',
    short_name: 'Zenth',
    description: 'AI-powered fitness tracking platform. Peak is a direction, not a destination.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#080808',
    theme_color: '#080808',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  }
}
