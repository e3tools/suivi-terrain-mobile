/** Shapes of the MIS forms API (/api/v1/forms/) and of what the phone keeps locally. */

export type Answers = Record<string, unknown>;

export type FieldProperty = {
  type: string;
  enum?: string[];
  multi?: string[];
  format?: string;
  display?: string;
  validators?: Record<string, string | number | undefined>;
};

/**
 * A display condition. `field` (and `ref`) may name `previous:<field>`, `unit:<attribute>` or
 * `record:<field>` (see context.ts). `ref` compares with another answer instead of `value`
 * (expected = ref_offset + ref_scale × answer).
 */
export type Condition = {
  field: string;
  operator?: string;
  value?: string;
  is_parent_form?: boolean;
  logic?: 'AND' | 'OR';
  ref?: string;
  ref_scale?: number;
  ref_offset?: number;
};

/** First rule that holds gives the answer (`value`, or `from` a reference); none: the agent answers. */
export type AutoRule = { conditions?: Condition[]; value?: unknown; from?: string };
/** First rule that holds limits the choices. */
export type ChoicesRule = { conditions?: Condition[]; choices: string[] };
/** Shown under the field when its conditions hold; never blocks. `{ref}` in the text is replaced. */
export type Warning = { conditions?: Condition[]; message: string };

export type FieldOptions = {
  label?: string;
  help?: string;
  order?: number;
  placeholder?: string;
  dependencies?: { conditions?: Condition[] } & Record<string, unknown>;
  auto?: AutoRule[];
  choices_by?: ChoicesRule[];
  warnings?: Warning[];
};

export type SchemaPage = {
  page: { properties?: Record<string, FieldProperty>; required?: string[] };
  options?: { fields?: Record<string, FieldOptions> };
};

export type Schema = { form?: SchemaPage[] };

export type RemoteAttachment = { id: number; client_uuid: string | null; field_name: string; url: string };

/** A lifecycle stage of a record type (e3MIS trackableobjects/lifecycle.py). */
export type Stage = { key: string; label: string };

/** An answer that moves the record to another stage; the first match wins. */
export type StageRule = { field: string; operator?: string; value?: string; to: string };

export type TrackableObjectType = {
  id: number;
  name: string;
  description: string;
  icon: string;
  color: string;
  identifier_field: string | null;
  schema: Schema;
  schema_version: number;
  can_create: boolean;
  /** Absent on servers before the lifecycle; empty when the type has none. */
  stages?: Stage[];
  creates_worksite?: boolean;
};

export type FollowUpEventType = {
  id: number;
  name: string;
  description: string;
  identifier_field: string | null;
  is_one_off: boolean;
  order: number;
  trackable_object_ids: number[];
  standalone: boolean;
  depends_on: number[];
  schema: Schema;
  schema_version: number;
  can_fill: boolean;
  /** Stages in which the event can be filled; empty or absent: any. */
  stages?: string[];
  stage_rules?: StageRule[];
};

export type Unit = {
  id: number;
  name: string;
  parent_id: number | null;
  level: string;
  level_order: number;
  /** Villages: urban or rural, and the check-in radius it gives (absent on older servers). */
  zone?: 'urban' | 'rural' | null;
  radius_m?: number | null;
  /** Population by sex, entered in the MIS (absent on older servers, null when unknown). */
  population_male?: number | null;
  population_female?: number | null;
};

export type RemoteRecord = {
  id: number;
  client_uuid: string | null;
  trackable_object_id: number;
  identifier: string;
  answers: Answers;
  stage?: string;
  visit_key?: string;
  version: number;
  schema_version: number | null;
  created_by_me: boolean;
  created_at: string;
  updated_at: string;
  attachments: RemoteAttachment[];
};

export type RemoteResponse = {
  id: number;
  client_uuid: string | null;
  follow_up_event_id: number;
  record_id: number | null;
  answers: Answers;
  visit_key?: string;
  version: number;
  schema_version: number | null;
  created_by_me: boolean;
  created_at: string;
  updated_at: string;
  attachments: RemoteAttachment[];
};

export type SyncPayload = {
  server_time: string;
  full: boolean;
  trackable_objects: TrackableObjectType[];
  follow_up_events: FollowUpEventType[];
  administrative_units: Unit[];
  my_unit_ids: number[];
  trackable_object_options: Record<string, { id: number; label: string }[]>;
  records: RemoteRecord[];
  record_ids: number[];
  responses: RemoteResponse[];
  response_ids: number[];
};

export type PushItem = {
  kind: 'record' | 'response';
  op: 'create' | 'update';
  client_uuid?: string;
  id?: number;
  base_version?: number;
  trackable_object_id?: number;
  follow_up_event_id?: number;
  record_id?: number;
  record_client_uuid?: string;
  answers: Answers;
  visit_key?: string;
  worksite_id?: string;
};

export type PushResult = {
  client_uuid: string | number | null;
  status: 'created' | 'updated' | 'duplicate' | 'conflict' | 'invalid' | 'forbidden' | 'not_found';
  id?: number;
  version?: number;
  reason?: 'stale' | 'already_answered';
  errors?: Record<string, string[]>;
  depends_on?: number[];
  server?: RemoteRecord | RemoteResponse;
};

/** Why an item waits for the agent (the "needs attention" list). */
export type Attention = {
  status: Exclude<PushResult['status'], 'created' | 'updated' | 'duplicate'>;
  reason?: PushResult['reason'];
  errors?: Record<string, string[]>;
  server?: { answers: Answers; version: number };
};

/** A record or follow-up response as the phone keeps it. `key` is stable across sync. */
type LocalBase = {
  key: string;
  id: number | null;
  answers: Answers;
  /** Server version the local answers are based on (0 for a record never sent). */
  version: number;
  created_by_me: boolean;
  created_at: string;
  updated_at: string;
  attachments: RemoteAttachment[];
  /** Waiting in the outbox. */
  pending: boolean;
  attention: Attention | null;
  /** Check-in key of the worksite visit it was filled in. */
  visit_key?: string;
};

/** `stage` is the server's; the stage shown also counts answers not sent yet (lifecycle.ts). */
export type LocalRecord = LocalBase & {
  trackable_object_id: number;
  stage?: string;
  /** The visited site this record describes (form 1 filled during a visit), sent once. */
  worksite_id?: string;
};
export type LocalResponse = LocalBase & { follow_up_event_id: number; record_key: string | null };

/** A photo taken for a form field, uploaded once its record or response exists on the server. */
export type LocalFile = {
  client_uuid: string;
  owner_kind: 'record' | 'response';
  owner_key: string;
  field_name: string;
  uri: string;
  uploaded: boolean;
};

export type OutboxOp = { seq: number; kind: 'record' | 'response'; op: 'create' | 'update'; key: string };
