import type { IconType } from "react-icons";

type Props = {
  icon: IconType;
  name: string;
} & (
  | { href: string; onClick?: never }
  | { href?: never; onClick: () => void }
);

export function ServiceBox({ icon: Icon, name, href, onClick }: Props) {
  const content = (
    <>
      <span className="category-icon-circle" aria-hidden="true">
        <Icon className="category-icon" />
      </span>
      <span className="category-tile-label">{name}</span>
    </>
  );
  return href ? (
    <a className="category-tile" href={href}>
      {content}
    </a>
  ) : (
    <button className="category-tile" type="button" onClick={onClick}>
      {content}
    </button>
  );
}
