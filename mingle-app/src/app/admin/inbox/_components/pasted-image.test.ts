import { describe, expect, it } from 'vitest'
import { pastedImageFile } from './inbox-room-view'

function clipboard(files: File[]): DataTransfer {
  return {
    items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    files,
  } as unknown as DataTransfer
}

describe('pastedImageFile', () => {
  it('takes a pasted PNG screenshot', () => {
    const png = new File([new Uint8Array([1])], 'shot.png', { type: 'image/png' })
    expect(pastedImageFile(clipboard([png]))).toBe(png)
  })

  it('ignores plain text and unsupported files', () => {
    const gif = new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' })
    expect(pastedImageFile(clipboard([gif]))).toBeNull()
    expect(pastedImageFile(clipboard([]))).toBeNull()
    expect(pastedImageFile(null)).toBeNull()
  })
})
