import BookingSelector from "@/app/components/BookingSelector";

export default async function BookShowtimePage({ params }) {
  const { showtimeId } = await params;
  return <BookingSelector showtimeId={showtimeId} />;
}
