import { Button } from "@/components/ui/button";

/** Stands in for the code until the user has a Jumpa tag to put in it. */
export function NoTagCard() {
  return (
    <section className="flex w-full flex-col items-center rounded-ticket bg-jumpa-white px-6 py-16 text-center">
      <h1 className="text-title leading-7 font-bold tracking-jumpa-snug text-jumpa-plum-950">
        Set your Jumpa Tag first
      </h1>
      <p className="mt-2 text-sm leading-5 text-jumpa-plum-500">
        You need a Jumpa Tag (like @alex.jumpa) to generate your personal Pay Me
        QR code.
      </p>
      <div className="mt-8 w-full">
        <Button variant="send" size="send" href="/profile">
          Set Jumpa Tag
        </Button>
      </div>
    </section>
  );
}
