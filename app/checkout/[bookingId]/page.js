import CheckoutPanel from "@/app/components/CheckoutPanel";

export default async function CheckoutPage({ params }) {
  const { bookingId } = await params;
  return <CheckoutPanel bookingId={bookingId} />;
}
