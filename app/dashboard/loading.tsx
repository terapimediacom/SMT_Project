'use client'

import { useLang } from '@/lib/i18n'

export default function Loading() {
  const { t } = useLang()
  return <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p>
}
