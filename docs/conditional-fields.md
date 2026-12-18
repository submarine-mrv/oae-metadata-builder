# Conditional Fields

How "show field X when field Y = Z" works, and why it touches so many files.

## Background

We want fields like `alkalinity_feedstock_custom` to only appear when the user picks "other" from a dropdown. Standard JSON Schema `if/then` handles this fine — but RJSF has opinions.

LinkML generates the conditional field in **both** root `properties` (with the full definition) and the `then` block (as an empty `{}`). RJSF doesn't care about the `then` — it sees the field in `properties` and renders it unconditionally. So the conditional is never actually conditional.

## How we work around it

There are three layers involved. Each one compensates for a different RJSF quirk.

### 1. Bundler moves field defs into `then`

`scripts/bundle-schema.mjs` — `fixConditionalFields()`

We delete the field from root `properties` and copy the full definition into the `then` block (replacing the empty `{}`). Now the field *only* exists inside the `if/then`, so RJSF can't render it unconditionally.

At this point the `$defs` still have `additionalProperties: false` from LinkML.

### 2. Schema views flip `additionalProperties` to `true`

`src/utils/schemaViews.ts` — `createSchemaView()`

Here's the annoying part: RJSF won't evaluate `if/then` at all when `additionalProperties: false`. The conditional fields just silently don't render. So when we promote a `$def` to a root-level form schema, we override `additionalProperties: true` for the ones that need conditionals.

Currently that's:
- **Intervention** — allOf with if/then for feedstock, feedstock_processing, feedstock_type
- **InterventionWithTracer** — same conditionals
- **ModelComponent** — root if/then on model_component_type
- **FieldDataset** — allOf with if/then on data_accessibility (`data_access_date` shows only for
  scheduled access), inherited from Dataset
- **ModelOutputDataset** — allOf with if/then on simulation_type, plus the data_accessibility rules

### 3. onChange cleanup catches orphaned data

`src/utils/conditionalFields.ts` — `cleanupConditionalFields()`

The `additionalProperties: true` override has a side effect. If a user picks "other", types something in the custom field, then switches back to a non-"other" value, RJSF holds onto the orphaned data and renders it as a raw key/value editor. Ugly.

`cleanupConditionalFields()` runs in `onChange` — it checks each trigger field and deletes the custom field's data when the trigger condition no longer holds. Form pages wire this up by passing their `ConditionalFieldPair[]` config.

## Why not just `additionalProperties: false`?

We tried. RJSF skips `if/then` evaluation entirely when `additionalProperties: false`. The JSON Schema validates correctly either way — this is purely an RJSF rendering limitation. If they fix it upstream, we could drop layers 2 and 3.

## Adding a new conditional field

1. **LinkML** (`oae-data-protocol`): add the `if/then` rule in schema YAML
2. **Bundler** (`scripts/bundle-schema.mjs`): add the field name to `conditionalFields` in `fixConditionalFields()`
3. **Cleanup** (`src/utils/conditionalFields.ts`): add a `ConditionalFieldPair`
4. **Form page**: make sure `onChange` calls `cleanupConditionalFields()` with the updated config
5. **Schema view** (`src/utils/schemaViews.ts`): if it's a new class, pass `hasConditionalFields: true` in `createSchemaView()`

## Watch the rule count

LinkML emits a bare root-level `if`/`then` for a single rule and wraps in `allOf` at two or more.
Rules inherited from a parent class change that count, so a class can move between the two shapes
without anyone touching it. `fixConditionalFields()` handles both. The `ModelOutputDataset`
`simulation_type` patch in `bundle-schema.mjs` originally only handled the root shape and silently
stopped applying when `Dataset` gained rules, which made `mcdr_forcing_description` required for
every model dataset. It now searches both shapes and throws if it fails to find exactly one match.

## Conditional on a list value, with no schema rule

`experiment_type_custom` shows only while `experiment_types` contains "other". The protocol has no
rule for it, because LinkML drops `has_member` conditions from the JSON Schema
(linkml/linkml#4165), so the field is a plain optional property on every experiment class. The
experiment page hides it through the uiSchema instead: `fieldExperimentUiSchemaWithoutCustomType`
sets `ui:widget: hidden` while "other" isn't selected, and the model form always hides it. The
`array-contains` pair in `EXPERIMENT_CONDITIONAL_FIELDS` drops the value once "other" is removed.

`dataset_type_custom` works the same way for a field dataset whose `dataset_type` is "other":
`datasetUiSchemaWithoutCustomType` hides it for every other type, the model output form always
hides it, and the pair in `DATASET_CONDITIONAL_FIELDS` drops the value on a type switch.

## Variable modal

Variables don't go through RJSF, so none of the above applies to them. A field in
`variableModalConfig.ts` can set `visibleWhen: { path, in }` to render only while the value at
`path` is one of `in`. A hidden field keeps its value while the modal is open, so switching back
restores it; `stripExtraVariableFields` drops whatever the chosen branch rejects on save. The pH
calibration fields use this to show dye details only when `standard_used` is `dye`.

Required markers in the modal come from `isFieldRequired()`. Under a discriminated union (the pH
calibration), the selected `standard_used` picks the branch whose `required` applies. With no
selection, a field counts as required only if every branch that has it requires it. `if/then`
rules apply against the current data, so "other" marks `standard_used_custom` as required. Under
an optional object (a generic variable's calibration), a field counts as required only once that
object has data, since that's when JSON Schema applies its `required`.
