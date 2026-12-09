import SecurityForm from "./security-form";

export default function SecurityPage() {
  const aiEnabled = process.env.TEAMBOARD_MCP_UI === "1" || process.env.TEAMBOARD_MCP_LOCAL_UI === "1";
  return <SecurityForm aiEnabled={aiEnabled} />;
}
