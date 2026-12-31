const currencyFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

const percentageFormatter = new Intl.NumberFormat('id-ID', {
  style: 'percent',
  signDisplay: 'always',
  maximumFractionDigits: 1,
})

const wibDateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function formatIdrCurrency(amount: number): string {
  return currencyFormatter.format(amount)
}

export function formatSignedPercentage(ratio: number): string {
  return percentageFormatter.format(ratio)
}

export function formatWibDateTime(value: string | Date): string {
  return `${wibDateTimeFormatter.format(new Date(value))} WIB`
}
