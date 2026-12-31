import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const screen = read('src/components/compose/compose-screen.tsx')
const editor = read('src/components/compose/compose-editor.tsx')
const editScreen = read('src/components/compose/edit-post-screen.tsx')

describe('write screen (QA 12-12)', () => {
  it('wraps the line above Post instead of cutting it short', () => {
    const start = screen.lastIndexOf('<p', screen.indexOf('data-qa="compose-publish-reason"'))
    const line = screen.slice(start, screen.indexOf('</p>', start))
    expect(line).toContain('{blockedReason ?? saveStatus}')
    expect(line).not.toContain('truncate')
    expect(line).not.toContain('line-clamp')
    expect(line).toContain('leading-[18px]')
  })

  it('says next to "Draft saved" that only the first photo is kept', () => {
    expect(screen).toContain('draftSavedLabel(copy.draftSaved, photoCopy.draftFirstPhotoOnly, photos.length)')
  })

  it('gives the caption its keyboard back after the photo picker', () => {
    expect(editor).toContain("from '@/components/LivePhoneDemo/picker-focus-restore'")
    // Remembered on the press: by the click Android has moved focus to the button.
    expect(editor.split('onPointerDown={rememberPickerFocus}').length - 1).toBeGreaterThanOrEqual(2)
    expect(editor).toContain('onPointerDown={multi ? rememberPickerFocus : undefined}')
    // The app's gallery says when it has closed; the system picker by change or cancel.
    expect(editor).toContain('if (pickerFocusRef.current) event.preventDefault()')
    expect(editor).toContain('if (props.onRequestPhotos?.(() => restorePickerFocus(APP_GALLERY_FOCUS_RESTORE_DELAY_MS))) return')
    expect(editor).toContain("input.addEventListener('cancel', onCancel)")
    expect(screen).toContain('onRequestPhotos={(onClosed) => requestNativePhotos({ onClosed })}')
    expect(screen).toContain('options.onClosed?.()')
  })
})

describe('edit post (QA 12-12)', () => {
  it('shows the photos after the first, which a save leaves as they are', () => {
    expect(editScreen).toContain('setOtherPhotos(post.images?.slice(1) ?? [])')
    expect(editScreen).toContain('keptPhotos={otherPhotos}')
    expect(editor).toContain('data-qa="compose-kept-photos"')
    expect(editor).toContain('{photoCopy.editOtherPhotos}')
    // Without a first photo the post shows none, so the strip goes with it.
    expect(editor).toContain('const keptPhotos = !multi && previewImage ? props.keptPhotos ?? [] : []')
    expect(editor).toContain('previewImage && keptPhotos.length ? [previewImage, ...keptPhotos] : undefined')
  })
})

describe('write screen: "text only" in the app\'s gallery (owner, 2027-01-01)', () => {
  it('folds the kinds and focuses the text box once the gallery is gone', () => {
    expect(screen).toContain("if (outcome === 'skipped' && options.first) writeStraightAway()")
    const start = screen.indexOf('function writeStraightAway()')
    const body = screen.slice(start, screen.indexOf('\n  }', start))
    expect(body).toContain('setCategoryChosen(true)')
    expect(body).toContain("getElementById('compose-body')?.focus({ preventScroll: true })")
  })
})
