import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

const Card: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  return (
    <div
      className={`glass-panel rounded-xl p-5 border shadow-sm ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export default Card;
