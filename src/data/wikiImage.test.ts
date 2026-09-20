import { describe, expect, it } from 'vitest'
import { wikiTitleFromUrl } from './wikiImage.ts'

describe('wikiTitleFromUrl', () => {
  it('reads the article title from a Wikipedia url', () => {
    expect(wikiTitleFromUrl('https://en.wikipedia.org/wiki/Bengal_famine_of_1943')).toBe(
      'Bengal_famine_of_1943',
    )
    expect(wikiTitleFromUrl('https://en.wikipedia.org/wiki/Black_Death')).toBe('Black_Death')
  })
})
