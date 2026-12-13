// Disposable preview fixture. This file is never imported by the application.
// Return the total count of photos in the two disjoint albums.
// For example, albums containing 3 and 2 photos should yield 5 photos.
export function totalPhotos(firstCount, secondCount) {
  return firstCount - secondCount;
}
