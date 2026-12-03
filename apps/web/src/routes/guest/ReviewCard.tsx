import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Heart, Star } from 'lucide-react';
import { COMPLIMENTS, LOW_RATING_THRESHOLD, type GuestSessionView, type ReviewDto } from '@tableflow/shared';
import { Button, Card, cn, Input, Textarea } from '../../components/ui';
import { errorMessage, request } from '../../lib/api';
import { loadGuestName } from '../../lib/guest-store';

const LABELS = ['', 'Poor', 'Not great', 'Okay', 'Good', 'Loved it'];

export function ReviewCard({
  view,
  token,
  onError,
}: {
  view: GuestSessionView;
  token: string;
  onError: (err: unknown) => void;
}) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [compliments, setCompliments] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [name, setName] = useState(loadGuestName);
  const [copied, setCopied] = useState(false);

  const submit = useMutation({
    mutationFn: () =>
      request<{ review: ReviewDto; googleReviewUrl: string | null }>('/guest/reviews', {
        token,
        body: {
          rating,
          compliments: rating > LOW_RATING_THRESHOLD ? compliments : [],
          comment: comment.trim() || undefined,
          guestName: name.trim() || undefined,
        },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['guest', 'session'] }),
    onError,
  });

  const review = submit.data?.review ?? view.myReview;
  const googleUrl = submit.data?.googleReviewUrl ?? view.restaurant.googleReviewUrl;

  if (review) {
    const low = review.rating <= LOW_RATING_THRESHOLD;
    const shareOnGoogle = async () => {
      // Google's form cannot be prefilled, so put their words on the clipboard to paste.
      if (review.comment) {
        try {
          await navigator.clipboard.writeText(review.comment);
          setCopied(true);
        } catch {
          /* clipboard blocked: they can still type */
        }
      }
      window.open(googleUrl!, '_blank', 'noopener,noreferrer');
    };
    return (
      <Card className="p-5 text-center">
        <Heart className="mx-auto size-8 fill-brand text-brand" aria-hidden />
        <p className="mt-2 font-display text-xl font-semibold">Thank you for the feedback</p>
        <p className="mt-1 text-sm text-stone-500">
          {low
            ? 'We’re sorry we fell short. The manager has been told and will come over to make it right.'
            : 'It means a lot to the whole team.'}
        </p>
        {googleUrl && (
          <div className="mt-4">
            <Button variant="outline" onClick={shareOnGoogle}>
              <ExternalLink className="size-4" /> Share it on Google
            </Button>
            {copied && (
              <p className="mt-2 text-xs text-stone-500">Your comment is copied: just paste it in.</p>
            )}
          </div>
        )}
      </Card>
    );
  }

  const shown = hover || rating;
  return (
    <Card className="p-5">
      <p className="text-center font-display text-xl font-semibold">How was everything?</p>
      <div
        className="mt-3 flex justify-center gap-1"
        role="radiogroup"
        aria-label="Rating"
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}, ${LABELS[n]}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setRating(n)}
            className="rounded-full p-1 transition active:scale-90"
          >
            <Star
              className={cn(
                'size-9 transition',
                n <= shown ? 'fill-amber-400 text-amber-400' : 'text-stone-300',
              )}
            />
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-center text-sm text-stone-500">{LABELS[shown]}</p>

      {rating > 0 && (
        <div className="mt-4 animate-fade-in space-y-4">
          {rating > LOW_RATING_THRESHOLD ? (
            <div>
              <p className="text-sm font-medium">What stood out?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {COMPLIMENTS.map((c) => {
                  const on = compliments.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setCompliments((xs) => (on ? xs.filter((x) => x !== c) : [...xs, c]))}
                      className={cn(
                        'h-8 rounded-full border px-3 text-sm transition',
                        on ? 'border-brand bg-brand text-brand-ink' : 'border-stone-200 bg-white',
                      )}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div>
            <label htmlFor="review-comment" className="text-sm font-medium">
              {rating > LOW_RATING_THRESHOLD
                ? 'Anything else? (optional)'
                : 'What went wrong? The manager will see this right away.'}
            </label>
            <Textarea
              id="review-comment"
              className="mt-1.5"
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="review-name" className="text-sm font-medium">
              Name <span className="font-normal text-stone-500">(optional)</span>
            </label>
            <Input
              id="review-name"
              className="mt-1.5"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {submit.isError && <p className="text-sm text-red-600">{errorMessage(submit.error)}</p>}
          <Button variant="brand" size="lg" block loading={submit.isPending} onClick={() => submit.mutate()}>
            Send feedback
          </Button>
        </div>
      )}
    </Card>
  );
}
