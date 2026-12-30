import { describe, expect, it } from 'vitest'
import { pinyinParts } from '@/lib/pinyin'

const read = (text: string) => pinyinParts(text).map((part) => part.pinyin ?? part.text.trim()).filter(Boolean).join(' ')

describe('pinyin over Chinese messages', () => {
  it('reads a character by its word', () => {
    expect(read('我去银行取钱，然后步行回家')).toBe('wǒ qù yín háng qǔ qián ， rán hòu bù xíng huí jiā')
    expect(read('他长大了，头发很长')).toBe('tā zhǎng dà le ， tóu fa hěn cháng')
    expect(read('重庆很重要')).toBe('chóng qìng hěn zhòng yào')
    expect(read('我觉得得到你的睡觉时间')).toBe('wǒ jué de dé dào nǐ de shuì jiào shí jiān')
    expect(read('音乐让我快乐')).toBe('yīn yuè ràng wǒ kuài lè')
    expect(read('了解了，为什么都在首都')).toBe('liǎo jiě le ， wèi shén me dōu zài shǒu dū')
    expect(read('每天都很开心')).toBe('měi tiān dōu hěn kāi xīn')
    expect(read('因为人很多，我不会计算')).toBe('yīn wèi rén hěn duō ， wǒ bù huì jì suàn')
    expect(read('你还好吗？还有好吃的吗')).toBe('nǐ hái hǎo ma ？ hái yǒu hǎo chī de ma')
  })

  it('reads traditional characters', () => {
    expect(read('我喜歡台灣的夜市')).toBe('wǒ xǐ huan tái wān de yè shì')
    expect(read('頭髮長長了')).toBe('tóu fa cháng cháng le')
    expect(read('為什麼還沒睡覺')).toBe('wèi shén me hái méi shuì jiào')
  })

  it('gives the text back unchanged, with everything else left alone', () => {
    const text = '行吧 lol 😂 123\n明天见！'
    expect(pinyinParts(text).map((part) => part.text).join('')).toBe(text)
    expect(pinyinParts('hello')).toEqual([{ text: 'hello', pinyin: null }])
    expect(pinyinParts('')).toEqual([])
  })
})
