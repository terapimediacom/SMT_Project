// TCMB (Central Bank of Turkey) daily bulletin → forex buying rates in TRY. Same source as Bondlio.
const CURRENCIES = ['GBP', 'EUR', 'USD', 'AUD', 'CHF', 'CAD']

export async function GET() {
  try {
    const response = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('TCMB unavailable')

    const xml = await response.text()
    const date = /\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/.exec(xml)
    if (!date) throw new Error('Missing TCMB bulletin date')

    const rates = CURRENCIES.flatMap((currency) => {
      const block = new RegExp(`<Currency\\b[^>]*\\bCurrencyCode="${currency}"[^>]*>([\\s\\S]*?)</Currency>`).exec(xml)?.[1]
      if (!block) return []
      const unit = Number(/<Unit>\s*(\d+)\s*<\/Unit>/.exec(block)?.[1]) || 1
      const rate = Number(/<ForexBuying>\s*([\d.]+)\s*<\/ForexBuying>/.exec(block)?.[1]) / unit
      return Number.isFinite(rate) && rate > 0 ? [{ currency, rate }] : []
    })
    if (!rates.length) throw new Error('Missing TCMB rates')

    return Response.json({ date: `${date[3]}-${date[2]}-${date[1]}`, rates }, {
      headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
    })
  } catch {
    return Response.json({ error: 'TCMB unavailable' }, { status: 503 })
  }
}
