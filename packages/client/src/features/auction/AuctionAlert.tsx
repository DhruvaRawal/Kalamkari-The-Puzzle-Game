import { playerName, type AuctionView, type PlayerId, type PlayerView } from '@kalamkari/shared';
import { useEffect, useRef, useState } from 'preact/hooks';
import { PieceShape } from '../../components/PieceShape';
import { classLabel } from '../../utils/format';

export interface AuctionAlertState {
  /** Changes every time the alert fires, so animations restart. */
  id: number;
  auction: AuctionView;
  seller: string;
}

const SHOW_MS = 2600;

/**
 * Fires when a player who isn't on this device puts a piece up for auction. In pass & play
 * everyone shares the screen and saw the sale happen, so it never fires there.
 */
export function useAuctionAlert(view: PlayerView, mine: PlayerId[]): [AuctionAlertState | null, () => void] {
  const auction = view.auction;
  const prev = useRef<number | null>(auction?.id ?? null);
  const [alert, setAlert] = useState<AuctionAlertState | null>(null);

  useEffect(() => {
    const before = prev.current;
    prev.current = auction?.id ?? null;
    if (!auction || auction.id === before || mine.includes(auction.sellerId)) return;
    setAlert({ id: Date.now(), auction, seller: playerName(view, auction.sellerId) });
  }, [auction?.id]);

  useEffect(() => {
    if (!alert) return;
    const t = setTimeout(() => setAlert(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [alert?.id]);

  return [alert, () => setAlert(null)];
}

/** "Auction started" pop-up with the piece's outline. Non-blocking, so bidding can start at once. */
export function AuctionAlert({ alert, onDismiss }: { alert: AuctionAlertState | null; onDismiss: () => void }) {
  if (!alert) return null;
  const kind = classLabel(alert.auction.pieceClass).toLowerCase();
  return (
    <div class="turn-alert auction-alert" key={alert.id} role="alert" onClick={onDismiss}>
      <div class="turn-alert-card">
        <PieceShape size={36} edges={alert.auction.edges} row={0} col={0} rows={1} cols={1} faceDown />
        <strong>Auction started!</strong>
        <span>
          {alert.seller} is selling {kind === 'edge' ? 'an' : 'a'} {kind} piece. Place your bids.
        </span>
      </div>
    </div>
  );
}
