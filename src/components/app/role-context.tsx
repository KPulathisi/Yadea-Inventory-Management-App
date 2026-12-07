"use client";

import { createContext, useContext } from "react";

const CanEditContext = createContext(true);

/** Tells every client component below whether the signed-in user may make changes. */
export function RoleProvider({ canEdit, children }: { canEdit: boolean; children: React.ReactNode }) {
  return <CanEditContext.Provider value={canEdit}>{children}</CanEditContext.Provider>;
}

/** False for view-only users. */
export function useCanEdit() {
  return useContext(CanEditContext);
}

/** Shows its children only to users who can make changes. */
export function EditOnly({ children }: { children: React.ReactNode }) {
  return useCanEdit() ? <>{children}</> : null;
}

/** Disables every input and button inside for view-only users (the values stay visible). */
export function ReadOnlyFieldset({ children }: { children: React.ReactNode }) {
  const canEdit = useCanEdit();
  return (
    <fieldset disabled={!canEdit} className="m-0 min-w-0 border-0 p-0">
      {children}
    </fieldset>
  );
}
