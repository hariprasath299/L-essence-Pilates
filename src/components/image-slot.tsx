import Image from 'next/image';

// Stand-in for the prototype's <image-slot> element (its JS was never
// exported). With `src` it frames the photograph (files in public/photos/);
// without, a small-caps note where the asset will sit. Either way the frame
// and aspect ratio come from the page's own .image-slot rules.
export function ImageSlot({
  label,
  placeholder,
  src,
  sizes = '(max-width: 800px) 100vw, 50vw',
  className,
}: {
  label: string;
  placeholder: string;
  src?: string;
  sizes?: string;
  className?: string;
}) {
  const cls = className ? `image-slot ${className}` : 'image-slot';
  if (src) {
    return (
      <div className={`${cls} photo`}>
        <Image src={src} alt={label} fill sizes={sizes} />
      </div>
    );
  }
  return (
    <div className={cls} role="img" aria-label={label}>
      <span>{placeholder}</span>
    </div>
  );
}
