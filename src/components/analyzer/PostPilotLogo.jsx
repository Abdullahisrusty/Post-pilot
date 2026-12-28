import { BrandLogo } from "../ui/BrandLogo";

export default function PostPilotLogo({
  size = 18,
  variant = "mark",
  theme = "auto",
  className = "",
}) {
  return <BrandLogo size={size} variant={variant} theme={theme} className={className} />;
}
