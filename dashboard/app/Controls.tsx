"use client";
import { Checkbox, Label, ListBox, Select } from "@heroui/react";
import type { ComponentProps } from "react";

export function CheckField({
  label,
  ...props
}: { label: string } & ComponentProps<typeof Checkbox>) {
  return (
    <Checkbox {...props}>
      <Checkbox.Content>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        <Label>{label}</Label>
      </Checkbox.Content>
    </Checkbox>
  );
}

type Choice = { value: string; label: string };
export function ChoiceField({
  label,
  hideLabel,
  name,
  items,
  value,
  initial,
  placeholder,
  required,
  onChange,
}: {
  label: string;
  hideLabel?: boolean;
  name?: string;
  items: Choice[];
  value?: string;
  initial?: string;
  placeholder?: string;
  required?: boolean;
  onChange?: (value: string) => void;
}) {
  return (
    <Select
      fullWidth
      name={name}
      aria-label={hideLabel ? label : undefined}
      isRequired={required}
      value={value}
      defaultValue={initial}
      placeholder={placeholder}
      onChange={(key) => {
        if (key != null) onChange?.(String(key));
      }}
    >
      {!hideLabel && <Label>{label}</Label>}
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox items={items}>
          {(item) => (
            <ListBox.Item id={item.value} textValue={item.label}>
              {item.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
