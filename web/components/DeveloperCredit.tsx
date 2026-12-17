import { CodeXml } from "lucide-react";
import { detwilProject } from "@/lib/detwil";

export function DeveloperCredit() {
  const { name, position } = detwilProject.developer;
  return (
    <p className="developer-credit">
      <span className="developer-credit-icon">
        <CodeXml size={16} aria-hidden="true" />
      </span>
      <span>
        ผู้พัฒนาระบบ : <strong>{name}</strong> {position}
      </span>
    </p>
  );
}

/** Footer of the studio and registration pages. */
export function SiteFooter() {
  return (
    <footer className="studio-footer">
      <p>SPMNK Innovation Hub · {detwilProject.ownerAgency}</p>
      <DeveloperCredit />
    </footer>
  );
}
