/**
 * Required consent checkbox for forms that collect or send personal data.
 *
 * Uses the native `required` attribute, so a form without `noValidate`
 * cannot be submitted until it is ticked. Links open in a new tab so the
 * user does not lose what they typed.
 */
export default function ConsentCheckbox({
  id,
  children,
  checked,
  onChange,
  className = "pp-consent-row",
  showPolicyLinks = true,
}) {
  const controlled = typeof checked === "boolean";
  return (
    <label htmlFor={id} className={className}>
      <input
        id={id}
        type="checkbox"
        required
        {...(controlled ? { checked, onChange: (e) => onChange?.(e.target.checked) } : {})}
      />
      <span>
        {children}
        {showPolicyLinks && (
          <>
            {" "}
            See the{" "}
            <a href="/terms" target="_blank" rel="noopener noreferrer">
              Terms
            </a>{" "}
            and{" "}
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </a>
            .
          </>
        )}
      </span>
    </label>
  );
}
