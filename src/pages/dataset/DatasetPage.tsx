import { Container, Group, Stack, Text, Title } from "@mantine/core";
import Form from "@rjsf/mantine";
import type { DescriptionFieldProps, RJSFSchema, RJSFValidationError, UiSchema } from "@rjsf/utils";
import { customizeValidator } from "@rjsf/validator-ajv8";
import Ajv2019 from "ajv/dist/2019";
import { useAtomValue, useSetAtom } from "jotai";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import AppLayout from "@/components/AppLayout";
import EmptyEntityPage from "@/components/EmptyEntityPage";
import FilenamesField from "@/components/FilenamesField";
import IsoIntervalWidget from "@/components/IsoIntervalWidget";
import JsonPreviewSidebar from "@/components/JsonPreviewSidebar";
import CustomArrayFieldTitleTemplate from "@/components/rjsf/ArrayFieldTitleTemplate";
import BaseInputWidget from "@/components/rjsf/BaseInputWidget";
import CustomAddButton from "@/components/rjsf/CustomAddButton";
import CustomArrayFieldTemplate from "@/components/rjsf/CustomArrayFieldTemplate";
import CustomArrayFieldItemButtonsTemplate from "@/components/rjsf/CustomButtonsTemplate";
import CustomErrorList from "@/components/rjsf/CustomErrorList";
import CustomFieldTemplate from "@/components/rjsf/CustomFieldTemplate";
import CustomSelectWidget from "@/components/rjsf/CustomSelectWidget";
import CustomTextareaWidget from "@/components/rjsf/CustomTextareaWidget";
import DateTimeWidget from "@/components/rjsf/DateTimeWidget";
import DateWidget from "@/components/rjsf/DateWidget";
import LinkedExperimentIdWidget from "@/components/rjsf/LinkedExperimentIdWidget";
import ResponsiveObjectFieldTemplate from "@/components/rjsf/ResponsiveObjectFieldTemplate";
import CustomTitleFieldTemplate from "@/components/rjsf/TitleFieldTemplate";
import type { JSONSchema } from "@/components/schemaUtils";
import ValidationButton from "@/components/ValidationButton";
import VariablesField from "@/components/VariablesField";
import ViewOnlyBadge from "@/components/ViewOnlyBadge";
import { useFormValidation } from "@/hooks/useFormValidation";
import { replaceDatasetFormDataAtom } from "@/state/actions";
import { activeDatasetIdAtom, experimentCountAtom } from "@/state/atoms";
import { useDataset } from "@/state/hooks";
import type { DraftDataset } from "@/types/forms";
import { isModelOutputType } from "@/utils/datasetFields";
import { transformFormErrors } from "@/utils/errorTransformer";
import { isFormEmpty } from "@/utils/formDataCleanup";
import { parseDataset } from "@/utils/parseEntity";
import {
  getBaseSchema,
  getFieldDatasetSchema,
  getModelOutputDatasetSchema,
} from "@/utils/schemaViews";
import { validateDataset } from "@/utils/validation";
import { useCanEdit } from "@/workspace/useProjectAccess";
import modelOutputUiSchema from "./modelOutputUiSchema";
import fieldDatasetUiSchema, { datasetUiSchemaWithoutCustomType } from "./uiSchema";

const NoDescription: React.FC<DescriptionFieldProps> = () => null;

// Create validator with Draft 2019-09 support
const validator = customizeValidator({ AjvClass: Ajv2019 });

// Hidden submit button - we don't use RJSF's submit anymore
const HiddenSubmitButton = () => null;

const NO_DATA: DraftDataset = {};

/**
 * Replaces the `variables` item schema with a plain `array`.
 *
 * The `variables` array is rendered by the custom VariablesField (and edited via
 * the Variable Modal), not by RJSF's generic array/oneOf rendering — so the form
 * schema drops the item schema to keep RJSF from rendering it. Variable
 * *validation* is not skipped: it happens in the unified validateDataset() pass
 * against the discriminated schema, and those per-variable errors are injected
 * into the form's error list below.
 *
 * Applies to both dataset types: FieldDataset variables are Variable subclasses,
 * ModelOutputDataset variables are ModelOutputVariable.
 */
function withVariablesAsPlainArray(schema: any) {
  if (schema.properties?.variables) {
    const originalVars = schema.properties.variables;
    // Extract title/description if they exist (handle boolean schema case)
    const title = typeof originalVars === "object" ? originalVars.title : undefined;
    const description = typeof originalVars === "object" ? originalVars.description : undefined;

    schema.properties = {
      ...schema.properties,
      variables: {
        type: "array",
        title,
        description,
      },
    };
  }

  return schema;
}

type DatasetFormKind = "model_output" | "other" | "field";
const formsByKind = new Map<DatasetFormKind, { schema: RJSFSchema; uiSchema: UiSchema }>();

/** The schema and uiSchema the RJSF form renders, one object per form since RJSF caches by identity. */
function datasetForm(datasetType: unknown) {
  const kind: DatasetFormKind = isModelOutputType(datasetType)
    ? "model_output"
    : datasetType === "other"
      ? "other"
      : "field";
  let form = formsByKind.get(kind);
  if (!form) {
    form =
      kind === "model_output"
        ? {
            schema: withVariablesAsPlainArray(getModelOutputDatasetSchema()),
            uiSchema: modelOutputUiSchema,
          }
        : {
            schema: withVariablesAsPlainArray(getFieldDatasetSchema()),
            uiSchema: kind === "other" ? fieldDatasetUiSchema : datasetUiSchemaWithoutCustomType,
          };
    formsByKind.set(kind, form);
  }
  return form;
}

export default function DatasetPage() {
  const canEdit = useCanEdit();
  const activeDatasetId = useAtomValue(activeDatasetIdAtom);
  const replaceDatasetFormData = useSetAtom(replaceDatasetFormDataAtom);

  const currentDataset = useDataset(activeDatasetId);
  const formData = currentDataset?.formData ?? NO_DATA;
  const { schema: activeSchema, uiSchema: activeUiSchema } = datasetForm(formData.dataset_type);

  const hasExperiments = useAtomValue(experimentCountAtom) > 0;

  // AJV validation result, memoized on form data. Handles the polymorphic
  // variable workaround internally via validateDataset().
  const validationResult = useMemo(
    () => validateDataset(formData, { hasExperiments }),
    [formData, hasExperiments],
  );
  const missingRequired = useMemo(
    () => validationResult.errors.filter((e) => e.name === "required").length,
    [validationResult],
  );
  const otherErrors = validationResult.errors.length - missingRequired;
  const isEmpty = useMemo(() => isFormEmpty(formData), [formData]);

  const validation = useFormValidation({
    missingRequired,
    otherErrors,
    isEmpty,
  });

  // Reset error-list visibility when switching active dataset so the
  // new one doesn't inherit the previous one's open/closed state.
  useEffect(() => {
    validation.closeErrorList();
  }, [activeDatasetId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ref for formData so transformErrors can access latest data without
  // being recreated on every keystroke
  const formDataRef = useRef(formData);
  formDataRef.current = formData;

  // Wrap error transformer to:
  // 1. Suppress experiment_id errors when no experiments exist
  // 2. Inject per-variable validation errors from validateDataset (the form
  //    schema renders variables via VariablesField and omits their item schema)
  const customTransformErrors = useMemo(() => {
    return (errors: RJSFValidationError[]) => {
      let transformed = transformFormErrors(errors, formDataRef.current);

      // Hide required-field errors from inline display unless the user has
      // explicitly clicked the badge to reveal the full error list.
      if (!validation.showErrorList) {
        transformed = transformed.filter((e) => e.name !== "required");
      }
      if (!hasExperiments) {
        transformed = transformed.filter(
          (e) =>
            !(
              e.name === "required" &&
              (e.params?.missingProperty === "experiment_id" || e.property === ".experiment_id")
            ),
        );
      }

      // Inject per-variable errors into RJSF's error list. The form schema omits
      // the variable item schema (variables are rendered by VariablesField), so
      // validateDataset is the source of variable validation. Applies to both
      // dataset types — model output datasets carry ModelOutputVariable entries.
      const datasetResult = validateDataset(formDataRef.current, { hasExperiments });
      const variableErrors = datasetResult.errors.filter((e) => e.name === "variable");
      if (variableErrors.length > 0) {
        transformed = [...transformed, ...variableErrors];
      }

      return transformed;
    };
  }, [hasExperiments, validation.showErrorList]);

  const handleFormChange = useCallback(
    (e: any) => {
      if (!activeDatasetId) return;

      // The parse boundary: type-scoped field cleanup (including dropping
      // variables when dataset_type is model_output), conditional-field
      // cleanup, variable parsing, and empty-value cleanup in one pass.
      // Saved whole, so fields that cleanup removed on a type switch stay removed.
      replaceDatasetFormData(
        activeDatasetId,
        parseDataset(e.formData, getBaseSchema() as JSONSchema),
      );
    },
    [activeDatasetId, replaceDatasetFormData],
  );

  // Show message if no dataset is selected
  if (!currentDataset) {
    return (
      <EmptyEntityPage
        title="No Dataset Selected"
        description="Please create or select a dataset from the Overview page."
      />
    );
  }

  return (
    <AppLayout noScroll>
      <div
        style={{
          flex: 1,
          overflow: "auto",
        }}
      >
        <Container size="md" py="lg">
          <Stack gap="sm">
            <Group align="center" gap="md">
              <Title order={2}>Dataset Metadata: {currentDataset.name}</Title>
              <ViewOnlyBadge />
              <ValidationButton
                badgeState={validation.badgeState}
                missingRequired={validation.missingRequired}
                otherErrors={validation.otherErrors}
                onClick={validation.handleClick}
              />
            </Group>
            <Text c="dimmed">
              Define metadata for your dataset including data files, platform information, and
              variable specifications.
            </Text>
          </Stack>

          <Form
            disabled={!canEdit}
            ref={validation.formRef}
            schema={activeSchema}
            uiSchema={activeUiSchema}
            formData={formData}
            onChange={handleFormChange}
            validator={validator}
            transformErrors={customTransformErrors}
            omitExtraData={false}
            liveOmit={false}
            liveValidate
            noHtml5Validate
            formContext={{
              onCloseErrorList: validation.closeErrorList,
              variableErrors: validationResult.errorsByVariableIndex,
            }}
            experimental_defaultFormStateBehavior={{
              arrayMinItems: { populate: "never" },
              emptyObjectFields: "skipEmptyDefaults",
              constAsDefaults: "never",
            }}
            fields={{
              FilenamesField: FilenamesField,
              VariablesField: VariablesField,
            }}
            widgets={{
              IsoIntervalWidget,
              CustomSelectWidget: CustomSelectWidget,
              TextWidget: BaseInputWidget,
              textarea: CustomTextareaWidget,
              LinkedExperimentIdWidget: LinkedExperimentIdWidget,
              DateTimeWidget: DateTimeWidget,
              // RJSF picks `DateWidget` by name for `format: date`.
              DateWidget: DateWidget,
            }}
            templates={{
              DescriptionFieldTemplate: NoDescription,
              FieldTemplate: CustomFieldTemplate,
              ObjectFieldTemplate: ResponsiveObjectFieldTemplate,
              ArrayFieldTemplate: CustomArrayFieldTemplate,
              ArrayFieldTitleTemplate: CustomArrayFieldTitleTemplate,
              ArrayFieldItemButtonsTemplate: CustomArrayFieldItemButtonsTemplate,
              TitleFieldTemplate: CustomTitleFieldTemplate,
              ErrorListTemplate: CustomErrorList,
              ButtonTemplates: {
                AddButton: CustomAddButton,
                SubmitButton: HiddenSubmitButton,
              },
            }}
            showErrorList={validation.showErrorList ? "top" : false}
          />
        </Container>
      </div>

      <JsonPreviewSidebar data={formData} />
    </AppLayout>
  );
}
