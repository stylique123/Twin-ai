// @vitest-environment jsdom
//
// QE v2 contract (docs/notes/qe-v2-contract.md): the script's final note renders from the shared example file
// scripts/ops/fixtures/qe-response-shapes.json, which the backend tests its own responses against. Fictional fixtures only.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFinalNote } from './qeV2'
import { FinalNoteCard } from '../components/FinalNoteCard'

const F = JSON.parse(readFileSync(resolve(__dirname, '../../../../scripts/ops/fixtures/qe-response-shapes.json'), 'utf8'))

afterEach(cleanup)

describe('script with a note', () => {
  const bp = F.script_with_note.body.blueprint
  it('reads final_note and shows "What was missing" with each line', () => {
    const note = readFinalNote(bp)
    expect(note?.short).toBe(true)
    render(<MemoryRouter><FinalNoteCard blueprint={bp} /></MemoryRouter>)
    expect(screen.getByText('What was missing')).toBeTruthy()
    for (const m of bp.final_note.missing) expect(screen.getByText(`· ${m}`)).toBeTruthy()
    expect(screen.getByText('Run it again')).toBeTruthy()
  })
  it('a string final_note (the worker request note) is not a note', () => {
    expect(readFinalNote({ final_note: 'her request' })).toBeNull()
    render(<MemoryRouter><FinalNoteCard blueprint={{ final_note: 'her request' }} /></MemoryRouter>)
    expect(screen.queryByTestId('final-note')).toBeNull()
  })
})

describe('request_note rename', () => {
  it('only an object final_note is a note, before and after the rename', () => {
    expect(readFinalNote(F.worker_payload_rename.before)).toBeNull()
    expect(readFinalNote(F.worker_payload_rename.after)).toBeNull()
    expect(readFinalNote(F.script_with_note.body.blueprint)).not.toBeNull()
  })
})
