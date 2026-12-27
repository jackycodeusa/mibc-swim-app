import { createContext, useContext } from 'react';

/**
 * The question a control answers. Labeled (features/manager/field) sets it, and
 * the control inside reads it out, so a screen reader says "Pronouns, she/her"
 * and not only "she/her".
 */
export const FieldLabelContext = createContext<{ label?: string; hintId?: string }>({});

export const useFieldLabel = () => useContext(FieldLabelContext);
