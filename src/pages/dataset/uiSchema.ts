// uiSchema.ts - Dataset form UI schema configuration

import schema from "@/schema/schema.bundled.json";
import { halfWidthStyle, nestedItemStyle, textAreaWidget } from "@/uiSchemaConstants";
import { generateEnumNames } from "@/utils/enumDecorator";

const enumNames = generateEnumNames(schema, [
  "DatasetType",
  "DataProductType",
  "DataAccessibility",
  "ResearcherIDType",
]);

// UI schema configuration for dataset form
const datasetUiSchema = {
  "ui:title": "",
  "ui:options": {
    expandable: false,
  },
  "ui:order": [
    "name",
    "data_accessibility",
    "data_access_link",
    "data_access_date",
    "experiment_id",
    "description",
    "temporal_coverage",
    "dataset_type",
    "dataset_type_custom",
    "data_product_type",
    "filenames",
    "platform_info",
    "data_submitter",
    "author_list_for_citation",
    "qc_flag_scheme",
    "calibration_files",
    "license",
    "fair_use_data_request",
    "variables",
    "*",
  ],
  name: {
    ...textAreaWidget,
    "ui:placeholder": "Brief descriptive sentence summarizing the dataset content",
  },
  data_accessibility: {
    ...halfWidthStyle,
    "ui:widget": "CustomSelectWidget",
    "ui:enumNames": enumNames.DataAccessibility,
    "ui:descriptionModal": true,
  },
  data_access_link: {
    ...halfWidthStyle,
    "ui:placeholder": "https://doi.org/10.25921/...",
  },
  data_access_date: {
    ...halfWidthStyle,
    "ui:placeholder": "YYYY-MM-DD",
    "ui:descriptionModal": true,
  },
  description: textAreaWidget,
  // Project ID - hidden, auto-inferred from parent project
  project_id: {
    "ui:widget": "hidden",
  },
  experiment_id: {
    ...halfWidthStyle,
    "ui:widget": "LinkedExperimentIdWidget",
    "ui:title": "Experiment",
    "ui:descriptionModal": true,
  },
  temporal_coverage: {
    "ui:widget": "IsoIntervalWidget",
    "ui:title": "",
    "ui:style": { width: "50%" },
    "ui:options": {
      endDateRequired: true,
    },
  },
  dataset_type: {
    ...halfWidthStyle,
    "ui:widget": "CustomSelectWidget",
    "ui:enumNames": enumNames.DatasetType,
    // Description carries a markdown link, which a tooltip would show literally
    "ui:descriptionModal": true,
  },
  dataset_type_custom: {
    ...halfWidthStyle,
    "ui:placeholder": "Specify other dataset type",
  },
  data_product_type: {
    ...halfWidthStyle,
    "ui:widget": "CustomSelectWidget",
    "ui:enumNames": enumNames.DataProductType,
  },
  filenames: {
    "ui:field": "FilenamesField",
    "ui:title": "Dataset Filenames",
  },
  platform_info: {
    "ui:style": nestedItemStyle,
    "ui:order": ["name", "platform_type", "platform_id", "owner", "country"],
    name: {
      "ui:placeholder": "e.g., R/V Wecoma",
    },
    platform_type: {
      "ui:widget": "CustomSelectWidget",
      "ui:viewAllLink": "http://vocab.nerc.ac.uk/collection/L06/current/",
      // Description carries vocabulary URLs a hover tooltip won't let users copy
      "ui:descriptionModal": true,
    },
    platform_id: {
      "ui:placeholder": "Unique identifier for the platform",
      // Description carries vocabulary URLs a hover tooltip won't let users copy
      "ui:descriptionModal": true,
    },
    owner: {
      "ui:placeholder": "Institution that owns the platform",
    },
    country: {
      "ui:placeholder": "e.g., US",
    },
  },
  data_submitter: {
    "ui:style": nestedItemStyle,
    "ui:order": ["name", "email", "phone", "identifier", "identifier_type", "role", "affiliation"],
    name: {
      "ui:placeholder": "Full name of the data submitter",
    },
    email: {
      "ui:placeholder": "email@example.com",
    },
    phone: {
      "ui:placeholder": "+1-555-555-5555",
    },
    identifier: {
      "ui:placeholder": "https://orcid.org/0000-0000-0000-0000",
    },
    identifier_type: {
      "ui:widget": "CustomSelectWidget",
      "ui:enumNames": enumNames.ResearcherIDType,
    },
    role: {
      "ui:placeholder": "e.g., Data Submitter, Principal Investigator",
    },
    affiliation: {
      "ui:title": "Affiliation",
      "ui:order": ["name", "identifier", "country"],
      name: {
        "ui:title": "Organization Name",
        "ui:placeholder": "Institution or organization",
      },
      identifier: {
        "ui:title": "Organization ROR",
        "ui:placeholder": "https://ror.org/...",
      },
      country: {
        "ui:placeholder": "e.g., US",
      },
    },
  },
  author_list_for_citation: {
    "ui:widget": "textarea",
    "ui:placeholder": "Lastname1, Firstname1; Lastname2, Firstname2; ...",
    "ui:descriptionModal": true,
  },
  qc_flag_scheme: {
    ...textAreaWidget,
    "ui:placeholder": "Describe what quality control flags stand for...",
  },
  calibration_files: {
    "ui:field": "FilenamesField",
  },
  license: {
    ...textAreaWidget,
    "ui:placeholder": "License terms for data usage (e.g., CC BY 4.0)",
  },
  fair_use_data_request: {
    ...textAreaWidget,
    "ui:placeholder": "Statement regarding how this dataset should be used",
  },
  // Variables field - rendered as a custom field with table and modal
  variables: {
    "ui:field": "VariablesField",
  },
};

/** The field dataset form while the dataset type is not "other". */
export const datasetUiSchemaWithoutCustomType = {
  ...datasetUiSchema,
  dataset_type_custom: { "ui:widget": "hidden" },
};

export default datasetUiSchema;
