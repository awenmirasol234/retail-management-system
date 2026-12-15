import { useCallback, useEffect, useRef, useState } from "react";

export function usePosAnimation(options) {
  const safeOptions = options || {};
  const cartCollapsed = Boolean(safeOptions.cartCollapsed);
  const soundEnabledRef = useRef(true);
  const checkoutAudioRef = useRef(null);
  const [animationQueue, setAnimationQueue] = useState([]);
  const [activeFlyers, setActiveFlyers] = useState([]);
  const [cartBadgeBumping, setCartBadgeBumping] = useState(false);
  const [pendingSourceRect, setPendingSourceRect] = useState(null);
  const cartBadgeTimerRef = useRef(null);
  let initialAdding = {};
  if (safeOptions.initialAddingStates) {
    initialAdding = safeOptions.initialAddingStates;
  }
  const [addingStates, setAddingStates] = useState(initialAdding);
  const addingTimersRef = useRef({});

  useEffect(function cleanupAddingTimers() {
    return function cleanup() {
      const timers = addingTimersRef.current;
      for (const id in timers) {
        if (timers[id]) {
          clearTimeout(timers[id]);
        }
      }
      if (cartBadgeTimerRef.current) {
        clearTimeout(cartBadgeTimerRef.current);
        cartBadgeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(function loadSoundPreference() {
    if (typeof Audio === "function" && !checkoutAudioRef.current) {
      try {
        const preloaded = new Audio("/sounds/checkout.mp3");
        preloaded.preload = "auto";
        if (typeof preloaded.load === "function") {
          preloaded.load();
        }
        checkoutAudioRef.current = preloaded;
      } catch (error) {
        // Ignore audio preload errors
      }
    }
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const savedSound = window.localStorage.getItem("storeflow_sound_enabled");
        if (savedSound === "0") {
          soundEnabledRef.current = false;
        } else if (savedSound === "1") {
          soundEnabledRef.current = true;
        }
      }
    } catch (error) {
      // Ignore storage access errors
    }
  }, []);

  function playCheckoutSound() {
    if (!soundEnabledRef.current || typeof Audio !== "function") {
      return;
    }
    try {
      let audio = checkoutAudioRef.current;
      if (!audio) {
        audio = new Audio("/sounds/checkout.mp3");
        checkoutAudioRef.current = audio;
      }
      audio.currentTime = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function ignoreAudioError() {});
      }
    } catch (error) {
      // Ignore audio playback errors
    }
  }

  function setProductAddingState(productId, state) {
    if (addingTimersRef.current[productId]) {
      clearTimeout(addingTimersRef.current[productId]);
      delete addingTimersRef.current[productId];
    }

    setAddingStates(function updateAddingStates(previous) {
      const next = Object.assign({}, previous);
      if (state === "idle") {
        delete next[productId];
      } else {
        next[productId] = state;
      }
      return next;
    });

    if (state === "success" || state === "error") {
      addingTimersRef.current[productId] = setTimeout(function resetState() {
        setAddingStates(function (previous) {
          const next = Object.assign({}, previous);
          delete next[productId];
          return next;
        });
        delete addingTimersRef.current[productId];
      }, 900);
    }
  }

  function triggerFlyAnimation(product, sourceElementOrRect) {
    if (!product || typeof window === "undefined") {
      return;
    }
    let fromRect = null;
    if (sourceElementOrRect) {
      if (typeof sourceElementOrRect.getBoundingClientRect === "function") {
        fromRect = sourceElementOrRect.getBoundingClientRect();
      } else if (sourceElementOrRect.left !== undefined) {
        fromRect = sourceElementOrRect;
      }
    }
    if (!fromRect) {
      fromRect = {
        left: window.innerWidth / 2 - 22,
        top: window.innerHeight / 2 - 22,
        width: 44,
        height: 44
      };
    }

    const newItem = {
      id: "flyer-" + String(Date.now()) + "-" + String(Math.random()),
      product: product,
      fromRect: {
        left: fromRect.left,
        top: fromRect.top,
        width: fromRect.width,
        height: fromRect.height
      }
    };

    setAnimationQueue(function enqueue(previous) {
      const next = [];
      for (let i = 0; i < previous.length; i++) {
        next.push(previous[i]);
      }
      next.push(newItem);
      return next;
    });
  }

  useEffect(
    function processQueue() {
      if (animationQueue.length === 0) {
        return;
      }

      let toRect = null;
      if (typeof document !== "undefined") {
        const mobileTarget = document.querySelector('[data-cart-target="mobile-bar"]');
        if (mobileTarget && window.innerWidth < 768) {
          const rect = mobileTarget.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            toRect = rect;
          }
        }
        if (!toRect && cartCollapsed) {
          const collapsedTarget = document.querySelector('[data-cart-target="desktop-collapsed"]');
          if (collapsedTarget) {
            const rect = collapsedTarget.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              toRect = rect;
            }
          }
        }
        if (!toRect) {
          const expandedTarget = document.querySelector('[data-cart-target="desktop-expanded"]');
          if (expandedTarget) {
            const rect = expandedTarget.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              toRect = rect;
            }
          }
        }
      }

      if (!toRect && typeof window !== "undefined") {
        toRect = {
          left: window.innerWidth - 80,
          top: 60,
          width: 44,
          height: 44
        };
      }

      let duration = 650;
      if (animationQueue.length > 3) {
        duration = 360;
      } else if (animationQueue.length > 1) {
        duration = 480;
      }

      const nextFlyers = [];
      for (let index = 0; index < animationQueue.length; index++) {
        const nextItem = animationQueue[index];
        nextFlyers.push({
          id: nextItem.id,
          product: nextItem.product,
          fromRect: nextItem.fromRect,
          toRect: toRect,
          duration: duration
        });
      }

      setAnimationQueue([]);
      setActiveFlyers(function addActiveFlyers(previous) {
        return previous.concat(nextFlyers);
      });
    },
    [animationQueue, cartCollapsed]
  );

  const handleFlyerComplete = useCallback(function handleFlyerComplete(flyerId) {
    setActiveFlyers(function removeActiveFlyer(previous) {
      const remaining = [];
      for (let index = 0; index < previous.length; index++) {
        if (previous[index].id !== flyerId) {
          remaining.push(previous[index]);
        }
      }
      return remaining;
    });
    triggerCartBadgeBump();
  }, []);

  function triggerCartBadgeBump() {
    if (cartBadgeTimerRef.current) {
      clearTimeout(cartBadgeTimerRef.current);
    }
    setCartBadgeBumping(true);
    if (typeof window !== "undefined") {
      cartBadgeTimerRef.current = window.setTimeout(function resetBump() {
        setCartBadgeBumping(false);
        cartBadgeTimerRef.current = null;
      }, 200);
    }
  }

  return {
    activeFlyers: activeFlyers,
    cartBadgeBumping: cartBadgeBumping,
    pendingSourceRect: pendingSourceRect,
    setPendingSourceRect: setPendingSourceRect,
    addingStates: addingStates,
    setProductAddingState: setProductAddingState,
    triggerFlyAnimation: triggerFlyAnimation,
    triggerCartBadgeBump: triggerCartBadgeBump,
    handleFlyerComplete: handleFlyerComplete,
    playCheckoutSound: playCheckoutSound
  };
}
