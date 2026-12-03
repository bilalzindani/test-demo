import { Link } from '../../router';
import { useDocumentTitle } from '../hooks';

export default function NotFoundPage({ message }: { message?: string }) {
  useDocumentTitle('Not found');
  return (
    <div className="container page">
      <h1>We couldn’t find that</h1>
      <p className="page__lead">{message ?? 'The page you’re looking for doesn’t exist.'}</p>
      <Link to="/" className="btn btn--primary">
        Back to the showroom
      </Link>
    </div>
  );
}
