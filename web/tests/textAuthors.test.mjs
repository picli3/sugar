import test from 'node:test'
import assert from 'node:assert/strict'
import { authorInitials } from '../src/textAuthors.ts'

test('initials come only from the public name and stay empty without letters', () => {
  assert.equal(authorInitials('Ana Ruiz'), 'AR')
  assert.equal(authorInitials('ana maría de la peña'), 'AP')
  assert.equal(authorInitials('Óscar'), 'Ó')
  assert.equal(authorInitials('(Equipo) 7'), 'E7')
  for (const empty of [null, undefined, '', '  ', '😀 —']) assert.equal(authorInitials(empty), '')
})
