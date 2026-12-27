"use client";

import { useId } from "react";
import { Field } from "@/components/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CATEGORIES, type DocumentCategory } from "./types";

export type DocumentDetails = {
  title: string;
  category: DocumentCategory;
  folder: string;
  tags: string;
  expiresOn: string;
};

type DocumentFieldsProps = {
  details: DocumentDetails;
  onChange: (change: Partial<DocumentDetails>) => void;
  folders: string[];
};

/** Shared by the upload form and the edit form. The inputs have no name: nothing is sent by the browser itself. */
export function DocumentFields({ details, onChange, folders }: DocumentFieldsProps) {
  const listId = useId();
  return (
    <>
      <Field label="নাম">
        {(id) => (
          <Input
            id={id}
            autoComplete="off"
            maxLength={200}
            required
            value={details.title}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category">
          {(id) => (
            <Select
              id={id}
              value={details.category}
              onChange={(event) => onChange({ category: event.target.value as DocumentCategory })}
            >
              {Object.entries(CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="মেয়াদ শেষ">
          {(id) => (
            <Input
              id={id}
              type="date"
              value={details.expiresOn}
              onChange={(event) => onChange({ expiresOn: event.target.value })}
            />
          )}
        </Field>
        <Field label="Folder">
          {(id) => (
            <>
              <Input
                id={id}
                list={listId}
                autoComplete="off"
                maxLength={60}
                value={details.folder}
                onChange={(event) => onChange({ folder: event.target.value })}
              />
              <datalist id={listId}>
                {folders.map((folder) => (
                  <option key={folder} value={folder} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Tag">
          {(id) => (
            <Input
              id={id}
              autoComplete="off"
              placeholder="কমা দিয়ে আলাদা"
              value={details.tags}
              onChange={(event) => onChange({ tags: event.target.value })}
            />
          )}
        </Field>
      </div>
    </>
  );
}
