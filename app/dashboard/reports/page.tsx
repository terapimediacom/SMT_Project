'use client'

import { ComingSoon } from '@/components/ui'
import { useLang } from '@/lib/i18n'

export default function Page() {
  const { t } = useLang()
  return <ComingSoon title={t.reports} text={`${t.comingSoon} (${t.phase} 6)`} />
}
