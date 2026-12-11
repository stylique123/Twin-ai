/**
 * ONE FLOW (owner, 11 Dec): her story passages are stored for EVERY creator.
 * Before, only owners listed in PASSAGE_STORE_OWNERS were stored, the list was
 * never set on prod, and `story_passages` held 0 rows while the writer reads it
 * for her stories. PASSAGE_STORE_OWNERS=off is now only an emergency stop; any
 * other value (an old id list included) means everyone.
 */
export function passageStoreOn(_ownerId: string, list = process.env.PASSAGE_STORE_OWNERS ?? ''): boolean {
  return !/^(off|false|0|none)$/i.test(list.trim())
}

/**
 * The model story classifier in the re-mine (the regex rule scored 0 of 5 on
 * real spoken stories). ON for everyone; STORY_CLASSIFY=off stops it.
 */
export function storyClassifyOn(v: string | undefined = process.env.STORY_CLASSIFY): boolean {
  return !/^(off|false|0)$/i.test(String(v ?? '').trim())
}
