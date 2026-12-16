type Props = { name: string; filled?: boolean };

export default function RelayIcon({ name, filled = false }: Props) {
  return <span aria-hidden="true" className="relay-icon" data-filled={filled || undefined}>{name}</span>;
}
