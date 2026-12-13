import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTemplateFields, toFormField } from './customFields.js'

test('multi-select properties preserve options and selected tags in form templates', () => {
  const field = {
    key: 'setup',
    label: 'Setup',
    type: 'multiSelect',
    options: ['Breakout', 'Pullback'],
    value: ['Pullback']
  }

  assert.deepEqual(toFormField(field), field)
  assert.deepEqual(buildTemplateFields({ attributes: [field] }), [field])
})

test('multi-select properties carried from the latest trade retain their tag options', () => {
  const field = {
    key: 'setup',
    label: 'Setup',
    type: 'multiSelect',
    options: ['Breakout'],
    value: ['Breakout']
  }

  assert.deepEqual(buildTemplateFields({}, [{ createdAt: '2026-01-01', customFields: [field] }]), [{
    key: field.key,
    label: field.label,
    type: field.type,
    options: field.options
  }])
})

test('properties moved into journal defaults are not carried a second time by name', () => {
  const contextField = { key: 'context-confirmation', label: 'Confirmation', type: 'multiSelect', options: ['Volume'], value: [] }
  const tradeField = { ...contextField, key: 'trade-confirmation' }

  assert.deepEqual(buildTemplateFields({ attributes: [contextField] }, [{
    createdAt: '2026-01-01',
    customFields: [tradeField]
  }]), [contextField])
})
