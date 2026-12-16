'use client'

import { useTranslation } from '@/lib/i18n'

/** Hash Seoul, the team's 3D Gwanghwamun: a link from here gives it a way in from this site (visitors and search). */
const HASH_SEOUL_URL = 'https://hashseoul-win.minglelabs.app/?via=landing'

export default function Footer() {
  const { t } = useTranslation()

  return (
    <footer className="py-12 px-6 border-t border-gray-100 text-center bg-white">
      <p className="mb-3 text-sm">
        <a href={HASH_SEOUL_URL} className="text-text-muted underline underline-offset-4 hover:text-gray-900">
          {t('footer.hashSeoul')}
        </a>
      </p>
      <p className="text-text-muted text-sm">{t('footer.copyright')}</p>
    </footer>
  )
}
