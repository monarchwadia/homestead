// d~start(+action_gate, :sandbox.confirmation)
export function actionRequiresConfirmation(contract: unknown, action: string): boolean {
  if (!contract || typeof contract !== "object") return false;
  const actions = (contract as { actions?: unknown }).actions;
  if (!actions || typeof actions !== "object") return false;
  const entry = (actions as Record<string, unknown>)[action];
  return Boolean(entry && typeof entry === "object" && (entry as { confirm?: unknown }).confirm === true);
}
// d~end(+action_gate)
