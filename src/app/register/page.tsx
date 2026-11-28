import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ChickenIcon } from "@/components/icons";

// Placeholder: access requests (client companies and employees) are built in
// feature/owner-console and feature/company-users. The previous page checked a
// password stored in the browser and created nothing, so it was removed.
export default function RegisterPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background">
      <div className="container flex max-w-lg flex-col items-center">
        <div className="mb-8 flex items-center gap-2 text-2xl font-bold text-primary">
          <ChickenIcon className="h-8 w-8" />
          <h1 className="font-headline text-3xl font-bold text-foreground">PoultryPal</h1>
        </div>
        <Card className="w-full max-w-sm shadow-lg">
          <CardHeader>
            <CardTitle className="text-2xl font-headline">Request access</CardTitle>
            <CardDescription>Access requests are opening soon.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            For now, ask your administrator (or the PoultryPal team) to create your account. You will receive a
            username and a temporary password, and you will choose your own password at first sign-in.
          </CardContent>
          <CardFooter>
            <Button asChild className="w-full">
              <Link href="/">Back to sign in</Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
