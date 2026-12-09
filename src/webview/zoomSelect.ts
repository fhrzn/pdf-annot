import { scaleToPercent } from "../shared/zoom.js";

// The two "fit" choices also show the percentage they currently give. Any other zoom that is not in the list
// (from the + and - buttons or from scrolling) is shown through the hidden "custom" option
export function showZoomInSelect(select: HTMLSelectElement, scale: number, presetValue: string | undefined): void {
  const percent = scaleToPercent(scale);
  const customOption = select.querySelector<HTMLOptionElement>('option[value="custom"]') as HTMLOptionElement;
  customOption.hidden = true;

  for (const option of select.options) {
    if (option.dataset.label !== undefined) {
      option.textContent = option.value === presetValue ? `${option.dataset.label} (${percent}%)` : option.dataset.label;
    }
  }

  if (presetValue === "page-width" || presetValue === "page-fit") {
    select.value = presetValue;
    return;
  }

  const matchingOption = [...select.options].find((option) => option.dataset.percent === String(percent));
  if (matchingOption !== undefined) {
    select.value = matchingOption.value;
    return;
  }

  customOption.textContent = `${percent}%`;
  customOption.hidden = false;
  select.value = "custom";
}
