// Stand-in for the prototype's <image-slot> element (its JS was never
// exported): a framed small-caps note where the photograph or video poster
// will sit once real assets exist.
export function ImageSlot({
  label,
  placeholder,
  className,
}: {
  label: string;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={className ? `image-slot ${className}` : 'image-slot'} role="img" aria-label={label}>
      <span>{placeholder}</span>
    </div>
  );
}
