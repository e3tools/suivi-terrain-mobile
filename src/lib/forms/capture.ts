/**
 * Hand-off between a form's photo field and the in-app camera screen (no gallery: BR-11 applies
 * to form photos too). The form says which field it wants a photo for, then takes the result
 * when it regains focus.
 */
let requestedField: string | null = null;
let captured: { field: string; uri: string } | null = null;

export function requestFormPhoto(field: string) {
  requestedField = field;
  captured = null;
}

export function setFormPhoto(uri: string) {
  if (requestedField) captured = { field: requestedField, uri };
  requestedField = null;
}

export function takeFormPhoto() {
  const result = captured;
  captured = null;
  return result;
}
