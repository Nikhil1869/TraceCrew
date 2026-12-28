import { Link } from "react-router-dom";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return <EmptyState title="This page doesn't exist" action={<Button asChild><Link to="/recovery">Go to Recovery</Link></Button>}>The link may be old, or the address may have a typo.</EmptyState>;
}
