/**
 * Date formatters made once and used again. Making one takes far longer than
 * using it, most of all in the iPhone's engine, and a list needs one for every
 * row: an account in 813 rooms made 4,000 of them to open one room, and every
 * bubble in it made its own (2026-12-29).
 *
 * A locale the engine does not know throws, as the constructors do.
 */
const dateTimeFormats = new Map<string, Intl.DateTimeFormat>()
const relativeTimeFormats = new Map<string, Intl.RelativeTimeFormat>()

export function keptDateTimeFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  // A formatter keeps the time zone it was made in, and the phone may travel.
  const key = `${new Date().getTimezoneOffset()}|${locale}|${JSON.stringify(options)}`
  let format = dateTimeFormats.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options)
    dateTimeFormats.set(key, format)
  }
  return format
}

export function keptRelativeTimeFormat(locale: string, options: Intl.RelativeTimeFormatOptions): Intl.RelativeTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`
  let format = relativeTimeFormats.get(key)
  if (!format) {
    format = new Intl.RelativeTimeFormat(locale, options)
    relativeTimeFormats.set(key, format)
  }
  return format
}
