/** next/link の代わり（お試し版） */
import { forwardRef } from "react";
import { navigate, replace } from "./router";

type Props = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  replace?: boolean;
  prefetch?: boolean;
  scroll?: boolean;
};

const Link = forwardRef<HTMLAnchorElement, Props>(function Link(
  { href, replace: rep, prefetch: _p, scroll: _s, onClick, ...rest },
  ref,
) {
  return (
    <a
      ref={ref}
      href="#"
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        (rep ? replace : navigate)(href);
      }}
    />
  );
});
export default Link;
