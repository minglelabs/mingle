import { describe, expect, it } from 'vitest'
import { parseStorePrice, priceOfCoins, smallestPack } from './hash-unit-price'

describe('what a new chat costs in money', () => {
  it.each([
    ['₩1,500', 'KRW', 1500], ['¥160', 'JPY', 160], ['$0.99', 'USD', 0.99], ['US$1,299.99', 'USD', 1299.99],
    ['0,99 €', 'EUR', 0.99], ['1.500,00 €', 'EUR', 1500], ['Rp 15.000', 'IDR', 15000], ['25.000 ₫', 'VND', 25000],
    ['1 290,00 ₽', 'RUB', 1290], ['٤٫٩٩ ر.س.', 'SAR', 4.99], ['CHF 1’200.50', 'CHF', 1200.5], ['₹99', 'INR', 99],
  ])('reads %s', (text, currency, value) => expect(parseStorePrice(text, currency)).toBe(value))

  it('works out one chat from the pack', () => {
    const pack = { productId: 'coin_1000', totalCoins: 1000, displayPrice: '₩1,500', currency: 'KRW' }
    expect(priceOfCoins(pack, 100, 'ko')).toBe('₩150')
    expect(priceOfCoins({ ...pack, displayPrice: '$0.99', currency: 'USD' }, 100, 'en')).toBe('$0.10')
  })

  it('says nothing rather than something wrong', () => {
    const pack = { productId: 'p', totalCoins: 1000, displayPrice: null, currency: 'KRW' }
    expect(priceOfCoins(pack, 100, 'ko')).toBeNull()
    expect(priceOfCoins({ ...pack, displayPrice: 'Free' }, 100, 'ko')).toBeNull()
    expect(priceOfCoins({ ...pack, displayPrice: '₩5' }, 100, 'ko')).toBeNull()
    expect(priceOfCoins({ ...pack, displayPrice: '₩1,500', currency: null }, 100, 'ko')).toBeNull()
  })

  it('takes the smallest pack', () => {
    expect(smallestPack([{ productId: 'b', totalCoins: 3090, displayPrice: null }, { productId: 'a', totalCoins: 1000, displayPrice: null }])?.productId).toBe('a')
    expect(smallestPack([])).toBeNull()
  })
})
