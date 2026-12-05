import MovieDetails from "@/app/components/MovieDetails";

export default async function MoviePage({ params }) {
  const { id } = await params;
  return <MovieDetails movieId={id} />;
}
