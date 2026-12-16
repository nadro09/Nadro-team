export function PageBody({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-8 ${className}`}>
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </div>
  );
}

export function PageBodyWide({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-8 ${className}`}>
      <div className="mx-auto w-full max-w-7xl">{children}</div>
    </div>
  );
}
