/** Set while an account is being deleted so listeners do not re-seed default documents mid-purge. */
export const lifecycle = { deleting: false };
