import { CheckBoxes, Segmented, SelectMenu } from '@/components/controls';

/**
 * Pick one (`value`) or several (`values`) from a list, using the app's
 * standard controls: a segmented bar for a few short choices, square tick
 * boxes for a short multi-pick, and a dropdown with search for longer lists.
 */
export function Chips<T extends string>({
  options,
  value,
  values,
  onChange,
  disabled,
  placeholder,
}: {
  options: readonly { value: T; label: string; detail?: string }[];
  value?: T;
  values?: T[];
  onChange: (next: T) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const longest = Math.max(0, ...options.map((o) => o.label.length));
  if (values) {
    if (options.length <= 6) return <CheckBoxes options={options} values={values} onChange={onChange} disabled={disabled} />;
    return <SelectMenu options={options} values={values} onChange={onChange} disabled={disabled} placeholder={placeholder ?? 'Choose any'} />;
  }
  if (options.length <= 4 && longest <= 22) {
    return <Segmented options={options} value={value} onChange={onChange} disabled={disabled} />;
  }
  return <SelectMenu options={options} value={value} onChange={onChange} disabled={disabled} placeholder={placeholder ?? 'Choose one'} />;
}
